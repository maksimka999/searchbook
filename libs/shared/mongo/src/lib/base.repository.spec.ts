import { MongoBulkWriteError, ObjectId } from 'mongodb';
import type { Collection, Document } from 'mongodb';
import { BaseRepository, type PaginateParams } from './base.repository';
import { encodeCursor } from './cursor';

interface Doc extends Document {
  _id: ObjectId;
  year: number;
  title: string;
}

interface FakeCollection {
  collection: Collection<Doc>;
  find: jest.Mock;
  sort: jest.Mock;
  limit: jest.Mock;
  bulkWrite: jest.Mock;
  insertMany: jest.Mock;
}

function fakeCollection(rows: Doc[] = []): FakeCollection {
  const limit = jest
    .fn()
    .mockReturnValue({ toArray: () => Promise.resolve(rows) });
  const sort = jest.fn().mockReturnValue({ limit });
  const find = jest
    .fn()
    .mockReturnValue({ sort, toArray: () => Promise.resolve(rows) });
  const bulkWrite = jest.fn();
  const insertMany = jest.fn();

  return {
    collection: { find, bulkWrite, insertMany } as unknown as Collection<Doc>,
    find,
    sort,
    limit,
    bulkWrite,
    insertMany,
  };
}

class TestRepository extends BaseRepository<Doc> {
  constructor(collection: Collection<Doc>) {
    super(collection);
  }

  page(params: PaginateParams<Doc>) {
    return this.paginate(params);
  }

  upsert(docs: Doc[]) {
    return this.bulkUpsert(docs, (doc) => ({ _id: doc._id }));
  }

  insert(docs: Doc[]) {
    return this.insertMany(docs);
  }
}

function doc(year: number, title = 't'): Doc {
  return { _id: new ObjectId(), year, title };
}

const SORT = [
  ['year', -1],
  ['_id', 1],
] as const;

describe('BaseRepository.paginate', () => {
  it('fetches one extra row to decide whether a next page exists', async () => {
    const rows = [doc(2020), doc(2019)];
    const fake = fakeCollection(rows);

    const page = await new TestRepository(fake.collection).page({
      sort: SORT,
      limit: 5,
    });

    expect(fake.limit).toHaveBeenCalledWith(6);
    expect(page.items).toEqual(rows);
    expect(page.nextCursor).toBeNull();
  });

  it('trims the probe row and emits a cursor built from the last returned row', async () => {
    const rows = [doc(2020), doc(2019), doc(2018)];
    const fake = fakeCollection(rows);

    const page = await new TestRepository(fake.collection).page({
      sort: SORT,
      limit: 2,
    });

    expect(page.items).toEqual(rows.slice(0, 2));

    expect(page.nextCursor).toBe(encodeCursor([rows[1].year, rows[1]._id]));
  });

  it('translates a cursor into a keyset predicate ANDed onto the domain filter', async () => {
    const boundary = doc(2019);
    const fake = fakeCollection([]);

    await new TestRepository(fake.collection).page({
      filter: { title: 'dune' },
      sort: SORT,
      limit: 10,
      cursor: encodeCursor([boundary.year, boundary._id]),
    });

    expect(fake.find).toHaveBeenCalledWith(
      {
        $and: [
          { title: 'dune' },
          {
            $or: [
              { year: { $lt: 2019 } },
              { year: 2019, _id: { $gt: boundary._id } },
            ],
          },
        ],
      },
      undefined,
    );
    expect(fake.sort).toHaveBeenCalledWith({ year: -1, _id: 1 });
  });

  it('queries the bare filter on the first page', async () => {
    const fake = fakeCollection([]);

    await new TestRepository(fake.collection).page({
      filter: { title: 'dune' },
      sort: SORT,
      limit: 10,
    });

    expect(fake.find).toHaveBeenCalledWith({ title: 'dune' }, undefined);
  });

  it('rejects a malformed cursor as a 400, not a 500', async () => {
    const fake = fakeCollection([]);

    await expect(
      new TestRepository(fake.collection).page({
        sort: SORT,
        limit: 10,
        cursor: 'not-base64-json',
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('BaseRepository.bulkUpsert', () => {
  it('issues one upsert operation per document, unordered', async () => {
    const fake = fakeCollection();
    fake.bulkWrite.mockResolvedValue({
      matchedCount: 2,
      modifiedCount: 1,
      upsertedCount: 1,
    });
    const docs = [doc(2020), doc(2019)];

    const result = await new TestRepository(fake.collection).upsert(docs);

    expect(fake.bulkWrite).toHaveBeenCalledWith(
      [
        {
          updateOne: {
            filter: { _id: docs[0]._id },
            update: { $set: docs[0] },
            upsert: true,
          },
        },
        {
          updateOne: {
            filter: { _id: docs[1]._id },
            update: { $set: docs[1] },
            upsert: true,
          },
        },
      ],
      { ordered: false },
    );
    expect(result).toEqual({
      matched: 2,
      modified: 1,
      upserted: 1,
      errors: [],
    });
  });

  it('short-circuits an empty batch without touching the driver', async () => {
    const fake = fakeCollection();

    const result = await new TestRepository(fake.collection).upsert([]);

    expect(fake.bulkWrite).not.toHaveBeenCalled();
    expect(result).toEqual({
      matched: 0,
      modified: 0,
      upserted: 0,
      errors: [],
    });
  });

  it('counts the applied part of a partially failed batch and reports the rest', async () => {
    const fake = fakeCollection();
    const error = Object.assign(Object.create(MongoBulkWriteError.prototype), {
      result: { matchedCount: 8, modifiedCount: 8, upsertedCount: 1 },
      writeErrors: [
        { index: 3, errmsg: 'document too large' },
        { index: 7, errmsg: 'duplicate key' },
      ],
    });
    fake.bulkWrite.mockRejectedValue(error);

    const result = await new TestRepository(fake.collection).upsert([
      doc(2020),
    ]);

    expect(result).toEqual({
      matched: 8,
      modified: 8,
      upserted: 1,
      errors: [
        { index: 3, message: 'document too large' },
        { index: 7, message: 'duplicate key' },
      ],
    });
  });

  it('normalizes the driver reporting a lone failure as a bare object', async () => {
    const fake = fakeCollection();
    const error = Object.assign(Object.create(MongoBulkWriteError.prototype), {
      result: { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 },
      writeErrors: { index: 0, errmsg: 'duplicate key' },
    });
    fake.bulkWrite.mockRejectedValue(error);

    const result = await new TestRepository(fake.collection).upsert([
      doc(2020),
    ]);

    expect(result.errors).toEqual([{ index: 0, message: 'duplicate key' }]);
  });

  it('rethrows anything that is not a bulk write error', async () => {
    const fake = fakeCollection();
    fake.bulkWrite.mockRejectedValue(new Error('connection reset'));

    await expect(
      new TestRepository(fake.collection).upsert([doc(2020)]),
    ).rejects.toThrow('connection reset');
  });
});

describe('BaseRepository.insertMany', () => {
  it('inserts unordered and returns the count', async () => {
    const fake = fakeCollection();
    fake.insertMany.mockResolvedValue({ insertedCount: 3 });

    await expect(
      new TestRepository(fake.collection).insert([doc(2020)]),
    ).resolves.toBe(3);
    expect(fake.insertMany).toHaveBeenCalledWith([expect.any(Object)], {
      ordered: false,
    });
  });
});
