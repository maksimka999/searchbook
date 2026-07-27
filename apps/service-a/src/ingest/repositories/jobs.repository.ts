import { Injectable } from '@nestjs/common';
import type {
  DatasetFormat,
  IngestJobProgress,
  IngestJobStatus,
  IngestJobType,
  PaginatedResponse,
} from '@task/contracts';
import { BaseRepository, MongoService, type SortSpec } from '@task/mongo';
import { ObjectId, type WithId } from 'mongodb';
import { COLLECTIONS } from '../collections';

export interface JobDocument {
  type: IngestJobType;
  status: IngestJobStatus;
  progress: IngestJobProgress;
  filePath?: string;
  format?: DatasetFormat;
  error?: string;
  startedAt: Date;
  finishedAt?: Date;

  active?: typeof ACTIVE_SLOT;
}

const ACTIVE_SLOT = 'ingest';

const DUPLICATE_KEY = 11000;

const JOB_SORT: SortSpec = [['_id', -1]];

@Injectable()
export class JobsRepository extends BaseRepository<JobDocument> {
  constructor(mongo: MongoService) {
    super(mongo.getCollection<JobDocument>(COLLECTIONS.jobs));
  }

  async create(job: JobDocument): Promise<ObjectId | null> {
    try {
      const result = await this.collection.insertOne({
        ...job,
        active: ACTIVE_SLOT,
      });
      return result.insertedId;
    } catch (error) {
      if (isDuplicateKey(error)) return null;
      throw error;
    }
  }

  findById(id: string): Promise<WithId<JobDocument> | null> {
    if (!ObjectId.isValid(id)) return Promise.resolve(null);
    return this.collection.findOne({ _id: new ObjectId(id) });
  }

  async setFilePath(id: ObjectId, filePath: string): Promise<void> {
    await this.collection.updateOne({ _id: id }, { $set: { filePath } });
  }

  countRunning(): Promise<number> {
    return this.collection.countDocuments({ status: 'running' });
  }

  async patchProgress(
    id: ObjectId,
    progress: IngestJobProgress,
  ): Promise<void> {
    const fields = Object.fromEntries(
      Object.entries(progress).map(([name, value]) => [
        `progress.${name}`,
        value,
      ]),
    );
    await this.collection.updateOne({ _id: id }, { $set: fields });
  }

  async finish(
    id: ObjectId,
    status: Extract<IngestJobStatus, 'done' | 'failed'>,
    patch: { progress?: IngestJobProgress; error?: string } = {},
  ): Promise<void> {
    await this.collection.updateOne(
      { _id: id },
      {
        $set: {
          status,
          finishedAt: new Date(),
          ...(patch.progress ? { progress: patch.progress } : {}),
          ...(patch.error ? { error: patch.error } : {}),
        },
        $unset: { active: '' },
      },
    );
  }

  async failInterrupted(): Promise<number> {
    const result = await this.collection.updateMany(
      { status: 'running' },
      {
        $set: {
          status: 'failed',
          error: 'interrupted by service restart',
          finishedAt: new Date(),
        },
        $unset: { active: '' },
      },
    );
    return result.modifiedCount;
  }

  list(
    limit: number,
    cursor?: string,
  ): Promise<PaginatedResponse<WithId<JobDocument>>> {
    return this.paginate({ sort: JOB_SORT, limit, cursor });
  }
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === DUPLICATE_KEY
  );
}
