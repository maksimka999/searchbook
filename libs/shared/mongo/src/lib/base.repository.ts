import { MongoBulkWriteError } from 'mongodb';
import type {
  AnyBulkWriteOperation,
  Collection,
  Document,
  Filter,
  OptionalUnlessRequiredId,
  UpdateFilter,
  WithId,
} from 'mongodb';
import type { PaginatedResponse } from '@task/contracts';
import {
  buildKeysetFilter,
  cursorValuesOf,
  decodeCursor,
  encodeCursor,
  toMongoSort,
  type SortSpec,
} from './cursor';

export interface PaginateParams<T extends Document> {
  filter?: Filter<T>;

  sort: SortSpec;
  limit: number;
  cursor?: string;
  projection?: Document;
}

export interface BulkUpsertResult {
  matched: number;
  modified: number;
  upserted: number;

  errors: { index: number; message: string }[];
}

export abstract class BaseRepository<T extends Document> {
  protected constructor(protected readonly collection: Collection<T>) {}

  insertMany(documents: OptionalUnlessRequiredId<T>[]): Promise<number> {
    return this.collection
      .insertMany(documents, { ordered: false })
      .then((result) => result.insertedCount);
  }

  async bulkUpsert(
    documents: readonly T[],
    keyOf: (document: T) => Filter<T>,
    updateOf: (document: T) => UpdateFilter<T> = (document) =>
      ({ $set: document }) as unknown as UpdateFilter<T>,
  ): Promise<BulkUpsertResult> {
    if (documents.length === 0) {
      return { matched: 0, modified: 0, upserted: 0, errors: [] };
    }

    const operations = documents.map((document): AnyBulkWriteOperation<T> => ({
      updateOne: {
        filter: keyOf(document),
        update: updateOf(document),
        upsert: true,
      },
    }));

    try {
      const result = await this.collection.bulkWrite(operations, {
        ordered: false,
      });
      return {
        matched: result.matchedCount,
        modified: result.modifiedCount,
        upserted: result.upsertedCount,
        errors: [],
      };
    } catch (error) {
      if (error instanceof MongoBulkWriteError) {
        const result = error.result;

        const writeErrors = Array.isArray(error.writeErrors)
          ? error.writeErrors
          : [error.writeErrors];

        return {
          matched: result.matchedCount,
          modified: result.modifiedCount,
          upserted: result.upsertedCount,
          errors: writeErrors.map((writeError) => ({
            index: writeError.index,
            message: writeError.errmsg ?? 'write error',
          })),
        };
      }
      throw error;
    }
  }

  async paginate(
    params: PaginateParams<T>,
  ): Promise<PaginatedResponse<WithId<T>>> {
    const { filter = {}, sort, limit, cursor, projection } = params;

    const keyset = cursor
      ? buildKeysetFilter<T>(sort, decodeCursor(cursor))
      : undefined;
    const effectiveFilter = (
      keyset ? { $and: [filter, keyset] } : filter
    ) as Filter<T>;

    const rows = await this.collection
      .find(effectiveFilter, projection ? { projection } : undefined)
      .sort(toMongoSort(sort))
      .limit(limit + 1)
      .toArray();

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items,
      nextCursor:
        hasMore && last ? encodeCursor(cursorValuesOf(last, sort)) : null,
    };
  }
}
