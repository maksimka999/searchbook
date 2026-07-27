import {
  BadRequestException,
  ConflictException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import type {
  DatasetFormat,
  IngestJob,
  IngestJobProgress,
  IngestJobType,
  PaginatedResponse,
} from '@task/contracts';
import type { ObjectId, WithId } from 'mongodb';
import { access } from 'node:fs/promises';
import { basename } from 'node:path';
import {
  JobsRepository,
  type JobDocument,
} from '../repositories/jobs.repository';

@Injectable()
export class JobsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(JobsService.name);

  constructor(private readonly jobs: JobsRepository) {}

  async onApplicationBootstrap(): Promise<void> {
    const interrupted = await this.jobs.failInterrupted();
    if (interrupted > 0) {
      this.logger.warn(
        `marked ${interrupted} interrupted job(s) as failed after restart`,
      );
    }
  }

  async start(
    type: IngestJobType,
    details: { filePath?: string; format?: DatasetFormat },
  ): Promise<ObjectId> {
    const id = await this.jobs.create({
      type,
      status: 'running',
      progress: {},
      startedAt: new Date(),
      ...(details.filePath ? { filePath: details.filePath } : {}),
      ...(details.format ? { format: details.format } : {}),
    });

    if (id === null) throw alreadyRunning();
    return id;
  }

  async assertIdle(): Promise<void> {
    if ((await this.jobs.countRunning()) > 0) throw alreadyRunning();
  }

  attachFile(id: ObjectId, filePath: string): Promise<void> {
    return this.jobs.setFilePath(id, filePath);
  }

  async datasetPathOf(id: string): Promise<string> {
    const document = await this.jobs.findById(id);
    if (!document) throw new NotFoundException(`Ingest job ${id} not found`);
    if (document.type !== 'fetch') {
      throw new BadRequestException(
        `Job ${id} is a ${document.type} job; only a fetch produces a dataset file`,
      );
    }
    if (document.status !== 'done') {
      throw new BadRequestException(
        `Fetch job ${id} is ${document.status} — import once it is done`,
      );
    }
    if (!document.filePath) {
      throw new BadRequestException(`Fetch job ${id} recorded no dataset file`);
    }

    const filePath = document.filePath;
    try {
      await access(filePath);
    } catch {
      throw new GoneException(
        `The dataset of fetch job ${id} (${basename(filePath)}) is no longer on disk — ` +
          'older files are pruned by retention. Run a new fetch.',
      );
    }

    return filePath;
  }

  reportProgress(id: ObjectId, progress: IngestJobProgress): Promise<void> {
    return this.jobs.patchProgress(id, progress);
  }

  complete(id: ObjectId, progress: IngestJobProgress): Promise<void> {
    return this.jobs.finish(id, 'done', { progress });
  }

  fail(
    id: ObjectId,
    error: unknown,
    progress?: IngestJobProgress,
  ): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(`job ${id.toHexString()} failed: ${message}`);
    return this.jobs.finish(id, 'failed', {
      error: message,
      ...(progress ? { progress } : {}),
    });
  }

  async findById(id: string): Promise<IngestJob> {
    const document = await this.jobs.findById(id);
    if (!document) throw new NotFoundException(`Ingest job ${id} not found`);
    return toIngestJob(document);
  }

  async list(
    limit: number,
    cursor?: string,
  ): Promise<PaginatedResponse<IngestJob>> {
    const page = await this.jobs.list(limit, cursor);
    return { items: page.items.map(toIngestJob), nextCursor: page.nextCursor };
  }
}

function alreadyRunning(): ConflictException {
  return new ConflictException(
    'An ingest job is already running — poll GET /api/ingest/jobs and retry when it finishes',
  );
}

function toIngestJob(document: WithId<JobDocument>): IngestJob {
  const { _id, filePath, active, ...rest } = document;
  void active;
  return {
    id: _id.toHexString(),
    ...rest,
    ...(filePath ? { filePath: basename(filePath) } : {}),
  };
}
