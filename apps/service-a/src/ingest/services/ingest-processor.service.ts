import { Injectable, Logger } from '@nestjs/common';
import type { Book, IngestJobProgress } from '@task/contracts';
import { unlink } from 'node:fs/promises';
import type { ObjectId } from 'mongodb';
import { normalizeBook } from '../domain/dataset-record';
import { ParserRegistry } from '../parsers/parser.registry';
import { BooksRepository } from '../repositories/books.repository';
import {
  DeadLettersRepository,
  type DeadLetterDocument,
} from '../repositories/dead-letters.repository';
import { JobsService } from './jobs.service';

const BATCH_SIZE = 1_000;

const DEAD_LETTER_BATCH = 200;

const PROGRESS_EVERY_BATCHES = 5;

@Injectable()
export class IngestProcessorService {
  private readonly logger = new Logger(IngestProcessorService.name);

  constructor(
    private readonly parsers: ParserRegistry,
    private readonly books: BooksRepository,
    private readonly deadLetters: DeadLettersRepository,
    private readonly jobs: JobsService,
  ) {}

  async run(
    jobId: ObjectId,
    filePath: string,
    options: { deleteAfter: boolean },
  ): Promise<void> {
    const id = jobId.toHexString();
    const parser = this.parsers.forFile(filePath);

    let processed = 0;
    let inserted = 0;
    let updated = 0;
    let unchanged = 0;
    let failed = 0;
    let batches = 0;

    const progress = (): IngestJobProgress => ({
      processed,
      inserted,
      updated,
      unchanged,
      failed,
    });

    let batch: Book[] = [];
    let rejected: DeadLetterDocument[] = [];

    const flushRejected = async (): Promise<void> => {
      if (rejected.length === 0) return;
      await this.deadLetters.record(rejected);
      rejected = [];
    };

    const flushBatch = async (): Promise<void> => {
      if (batch.length === 0) return;

      const result = await this.books.upsertBatch(batch);
      inserted += result.upserted;
      updated += result.modified;

      unchanged += result.matched - result.modified;

      for (const writeError of result.errors) {
        failed += 1;
        rejected.push({
          jobId: id,
          raw: batch[writeError.index] ?? null,
          error: writeError.message,
          ts: new Date(),
        });
      }

      batch = [];
      batches += 1;

      if (rejected.length >= DEAD_LETTER_BATCH) await flushRejected();
      if (batches % PROGRESS_EVERY_BATCHES === 0) {
        await this.jobs.reportProgress(jobId, progress());
      }
    };

    try {
      for await (const raw of parser.parse(filePath)) {
        processed += 1;

        const normalized = normalizeBook(raw);
        if (!normalized.ok) {
          failed += 1;
          rejected.push({
            jobId: id,
            raw,
            error: normalized.error,
            ts: new Date(),
          });
          if (rejected.length >= DEAD_LETTER_BATCH) await flushRejected();
          continue;
        }

        batch.push(normalized.book);
        if (batch.length >= BATCH_SIZE) await flushBatch();
      }

      await flushBatch();
      await flushRejected();

      await this.jobs.complete(jobId, progress());
      this.logger.log(
        `ingest job ${id}: processed=${processed} inserted=${inserted} updated=${updated} unchanged=${unchanged} failed=${failed}`,
      );

      if (options.deleteAfter) await this.discard(filePath);
    } catch (error) {
      await flushRejected().catch(() => undefined);
      await this.jobs.fail(jobId, error, progress());
      if (options.deleteAfter) await this.discard(filePath);
    }
  }

  private async discard(filePath: string): Promise<void> {
    await unlink(filePath).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') {
        this.logger.warn(`could not remove ${filePath}: ${error.message}`);
      }
    });
  }
}
