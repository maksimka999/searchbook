import { Injectable } from '@nestjs/common';
import type {
  Book,
  BookSearchParams,
  PaginatedResponse,
} from '@task/contracts';
import {
  BaseRepository,
  MongoService,
  type BulkUpsertResult,
  type SortSpec,
} from '@task/mongo';
import type {
  AnyBulkWriteOperation,
  Document,
  Filter,
  ObjectId,
  UpdateFilter,
  WithId,
} from 'mongodb';
import { COLLECTIONS } from '../collections';
import { searchTerms } from '../domain/dataset-record';

export interface BookDocument extends Book {
  terms: string[];
}

const SEARCH_SORT: SortSpec = [
  ['year', -1],
  ['_id', 1],
];

const PUBLIC_FIELDS = { terms: 0 } as const;

const END_OF_RANGE = '￿';

@Injectable()
export class BooksRepository extends BaseRepository<BookDocument> {
  constructor(mongo: MongoService) {
    super(mongo.getCollection<BookDocument>(COLLECTIONS.books));
  }

  search(params: BookSearchParams): Promise<PaginatedResponse<WithId<Book>>> {
    return this.paginate({
      filter: buildSearchFilter(params),
      sort: SEARCH_SORT,
      limit: params.limit,
      cursor: params.cursor,
      projection: PUBLIC_FIELDS,
    });
  }

  upsertBatch(books: readonly Book[]): Promise<BulkUpsertResult> {
    return this.bulkUpsert(
      books.map((book) => ({ ...book, terms: searchTerms(book) })),
      (book) => ({ key: book.key }),
      (book) => {
        const { ingestedAt, ...fields } = book;
        return {
          $set: fields,
          $setOnInsert: { ingestedAt },
        } as UpdateFilter<BookDocument>;
      },
    );
  }

  pageMissingTerms(
    afterId: ObjectId | null,
    limit: number,
  ): Promise<WithId<BookDocument>[]> {
    const filter: Document = {
      terms: null,
      ...(afterId ? { _id: { $gt: afterId } } : {}),
    };

    return this.collection
      .find(filter as Filter<BookDocument>)
      .sort({ _id: 1 })
      .limit(limit)
      .toArray() as Promise<WithId<BookDocument>[]>;
  }

  async backfillTerms(books: readonly WithId<BookDocument>[]): Promise<number> {
    if (books.length === 0) return 0;

    const operations = books.map(
      (book): AnyBulkWriteOperation<BookDocument> => ({
        updateOne: {
          filter: { _id: book._id } as Filter<BookDocument>,
          update: {
            $set: { terms: searchTerms(book) },
          } as UpdateFilter<BookDocument>,
        },
      }),
    );

    const result = await this.collection.bulkWrite(operations, {
      ordered: false,
    });
    return result.modifiedCount;
  }
}

function buildSearchFilter(params: BookSearchParams): Filter<BookDocument> {
  const filter: Filter<BookDocument> = {};

  if (params.language) filter.languages = params.language;

  const year: { $gte?: number; $lte?: number } = {};
  if (params.yearFrom !== undefined) year.$gte = params.yearFrom;
  if (params.yearTo !== undefined) year.$lte = params.yearTo;
  if (year.$gte !== undefined || year.$lte !== undefined) filter.year = year;

  const clauses = termClauses(params.q);

  if (clauses.length === 1) Object.assign(filter, clauses[0]);
  else if (clauses.length > 1) filter.$and = clauses;

  return filter;
}

function termClauses(q: string | undefined): Filter<BookDocument>[] {
  if (!q) return [];

  const words = q
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
  if (words.length === 0) return [];

  const last = words[words.length - 1];
  const completed = new Set(words.slice(0, -1));

  return [
    ...[...completed].map((word): Filter<BookDocument> => ({ terms: word })),
    { terms: { $elemMatch: { $gte: last, $lt: last + END_OF_RANGE } } },
  ];
}
