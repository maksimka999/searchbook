import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sleep } from '@task/common';
import type { DatasetFormat } from '@task/contracts';
import { mkdir, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { ObjectId } from 'mongodb';
import type { Env } from '../../config/env.schema';
import { normalizeBook, toDatasetRecord } from '../domain/dataset-record';
import { createDatasetWriter } from '../writers/dataset-writer';
import { JobsService } from './jobs.service';
import { OpenLibraryClient, type SearchPage } from './open-library.client';

const PAGE_SIZE = 100;

const MAX_PAGES_PER_QUERY = 100;

const FETCH_CONCURRENCY = 3;

const WAVE_PAUSE_MS = 250;

const PROGRESS_EVERY_PAGES = 10;

const MAX_KEPT_DATASETS = 5;

export interface FetchOptions {
  queries: string[];
  format: DatasetFormat;
  targetCount: number;
}

type PageOutcome =
  | { pageNumber: number; page: SearchPage; error?: undefined }
  | { pageNumber: number; page?: undefined; error: Error };

@Injectable()
export class DatasetFetcherService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DatasetFetcherService.name);
  private readonly dataDir: string;

  constructor(
    private readonly client: OpenLibraryClient,
    private readonly jobs: JobsService,
    config: ConfigService<Env, true>,
  ) {
    this.dataDir = config.get('INGEST_DATA_DIR', { infer: true });
  }

  private buildFilePath(jobId: string, format: DatasetFormat): string {
    return join(this.dataDir, `dataset-${jobId}.${format}`);
  }

  async run(jobId: ObjectId, options: FetchOptions): Promise<void> {
    const { queries, format, targetCount } = options;

    await mkdir(this.dataDir, { recursive: true });

    const filePath = this.buildFilePath(jobId.toHexString(), format);
    await this.jobs.attachFile(jobId, filePath);

    const writer = createDatasetWriter(format, filePath);

    const seen = new Set<string>();
    let pagesFetched = 0;
    let recordsWritten = 0;
    let failed = 0;

    try {
      queryLoop: for (const query of queries) {
        for (
          let page = 1;
          page <= MAX_PAGES_PER_QUERY;
          page += FETCH_CONCURRENCY
        ) {
          const wave = Array.from(
            { length: FETCH_CONCURRENCY },
            (_, offset) => page + offset,
          )
            .filter((pageNumber) => pageNumber <= MAX_PAGES_PER_QUERY)
            .map(async (pageNumber): Promise<PageOutcome> => {
              try {
                return {
                  pageNumber,
                  page: await this.client.searchPage(
                    query,
                    pageNumber,
                    PAGE_SIZE,
                  ),
                };
              } catch (error) {
                return {
                  pageNumber,
                  error:
                    error instanceof Error ? error : new Error(String(error)),
                };
              }
            });

          const responses = await Promise.all(wave);
          let waveYieldedDocs = false;

          for (const outcome of responses) {
            pagesFetched += 1;

            if (outcome.error) {
              failed += 1;
              this.logger.warn(
                `giving up on "${query}" page ${outcome.pageNumber}: ${outcome.error.message}`,
              );
              continue;
            }

            if (outcome.page.docs.length > 0) waveYieldedDocs = true;

            for (const doc of outcome.page.docs) {
              if (seen.has(doc.key)) continue;

              const normalized = normalizeBook(doc);
              if (!normalized.ok) {
                failed += 1;
                continue;
              }

              seen.add(doc.key);
              await writer.write(toDatasetRecord(normalized.book));
              recordsWritten += 1;

              if (recordsWritten >= targetCount) break queryLoop;
            }
          }

          if (pagesFetched % PROGRESS_EVERY_PAGES < FETCH_CONCURRENCY) {
            await this.jobs.reportProgress(jobId, {
              pagesFetched,
              recordsWritten,
              failed,
            });
          }

          if (!waveYieldedDocs) break;

          await sleep(WAVE_PAUSE_MS);
        }
      }

      await writer.close();
      await this.jobs.complete(jobId, { pagesFetched, recordsWritten, failed });
      this.logger.log(
        `fetch job ${jobId.toHexString()} wrote ${recordsWritten} records to ${filePath}`,
      );
      await this.prune();
    } catch (error) {
      await writer.close().catch(() => undefined);
      await this.jobs.fail(jobId, error, {
        pagesFetched,
        recordsWritten,
        failed,
      });
      await this.prune();
    }
  }

  async prune(): Promise<void> {
    try {
      const entries = await readdir(this.dataDir).catch(() => []);
      const datasets = entries
        .filter((name) => name.startsWith('dataset-'))
        .sort();

      for (const name of datasets.slice(
        0,
        Math.max(0, datasets.length - MAX_KEPT_DATASETS),
      )) {
        await unlink(join(this.dataDir, name));
        this.logger.log(`pruned old dataset ${name}`);
      }
    } catch (error) {
      this.logger.warn(
        `could not prune ${this.dataDir}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  onApplicationBootstrap(): Promise<void> {
    return this.prune();
  }
}
