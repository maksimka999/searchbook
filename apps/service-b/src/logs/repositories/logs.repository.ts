import { Injectable } from '@nestjs/common';
import type {
  LogEntry,
  LogQueryParams,
  LogStatsBucket,
  PaginatedResponse,
} from '@task/contracts';
import { BaseRepository, MongoService, type SortSpec } from '@task/mongo';
import type { Filter, WithId } from 'mongodb';
import { COLLECTIONS } from '../collections';

export interface LogDocument extends LogEntry {
  createdAt: Date;
}

const LOG_SORT: SortSpec = [
  ['ts', -1],
  ['_id', -1],
];

@Injectable()
export class LogsRepository extends BaseRepository<LogDocument> {
  constructor(mongo: MongoService) {
    super(mongo.getCollection<LogDocument>(COLLECTIONS.logs));
  }

  insertBatch(entries: readonly LogDocument[]): Promise<number> {
    return this.insertMany(entries as LogDocument[]);
  }

  query(
    params: LogQueryParams,
  ): Promise<PaginatedResponse<WithId<LogDocument>>> {
    return this.paginate({
      filter: buildLogFilter(params),
      sort: LOG_SORT,
      limit: params.limit,
      cursor: params.cursor,
    });
  }

  stats(range: { fromMs?: number; toMs?: number }): Promise<LogStatsBucket[]> {
    const match = tsRangeFilter(range.fromMs, range.toMs);

    return this.collection
      .aggregate<LogStatsBucket>([
        ...(match ? [{ $match: { ts: match } }] : []),
        {
          $group: {
            _id: { service: '$service', type: '$type' },
            count: { $sum: 1 },
            avgDurationMs: { $avg: '$durationMs' },
          },
        },
        {
          $project: {
            _id: 0,
            service: '$_id.service',
            type: '$_id.type',
            count: 1,
            avgDurationMs: { $round: ['$avgDurationMs', 2] },
          },
        },
        { $sort: { service: 1, type: 1 } },
      ])
      .toArray();
  }
}

function buildLogFilter(params: LogQueryParams): Filter<LogDocument> {
  const filter: Filter<LogDocument> = {};

  if (params.type) filter.type = params.type;
  if (params.service) filter.service = params.service;
  if (params.status !== undefined) filter.status = params.status;

  const ts = tsRangeFilter(
    params.from !== undefined ? Date.parse(params.from) : undefined,
    params.to !== undefined ? Date.parse(params.to) : undefined,
  );
  if (ts) filter.ts = ts;

  return filter;
}

function tsRangeFilter(
  fromMs?: number,
  toMs?: number,
): { $gte?: number; $lte?: number } | undefined {
  const range: { $gte?: number; $lte?: number } = {};
  if (fromMs !== undefined && Number.isFinite(fromMs)) range.$gte = fromMs;
  if (toMs !== undefined && Number.isFinite(toMs)) range.$lte = toMs;
  return range.$gte !== undefined || range.$lte !== undefined
    ? range
    : undefined;
}
