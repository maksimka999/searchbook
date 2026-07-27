import { ObjectId } from 'mongodb';
import type { MongoService } from '@task/mongo';
import { BooksRepository } from './books.repository';

interface Recorder {
  repository: BooksRepository;
  find: jest.Mock;
  sort: jest.Mock;
  limit: jest.Mock;
  bulkWrite: jest.Mock;
}

function repository(rows: unknown[] = []): Recorder {
  const limit = jest
    .fn()
    .mockReturnValue({ toArray: () => Promise.resolve(rows) });
  const sort = jest.fn().mockReturnValue({ limit });
  const find = jest.fn().mockReturnValue({ sort });
  const bulkWrite = jest
    .fn()
    .mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 0 });
  const collection = { find, bulkWrite };
  const mongo = { getCollection: () => collection } as unknown as MongoService;

  return {
    repository: new BooksRepository(mongo),
    find,
    sort,
    limit,
    bulkWrite,
  };
}

describe('BooksRepository.search', () => {
  it('always sorts by the stable compound key ending in _id', async () => {
    const { repository: books, sort } = repository();

    await books.search({ limit: 20 });

    expect(sort).toHaveBeenCalledWith({ year: -1, _id: 1 });
  });

  it('queries everything when no filter is given', async () => {
    const { repository: books, find } = repository();

    await books.search({ limit: 20 });

    expect(find).toHaveBeenCalledWith({}, { projection: { terms: 0 } });
  });

  it('never ships the storage-only term array to the caller', async () => {
    const { repository: books, find } = repository();

    await books.search({ limit: 20 });

    expect(find.mock.calls[0][1]).toEqual({ projection: { terms: 0 } });
  });

  it('matches a partially typed word as a prefix range', async () => {
    const { repository: books, find } = repository();

    await books.search({ q: 'tolkie', limit: 20 });

    expect(find).toHaveBeenCalledWith(
      { terms: { $elemMatch: { $gte: 'tolkie', $lt: 'tolkie￿' } } },
      { projection: { terms: 0 } },
    );
  });

  it('confines the prefix range to a single term, never across two', async () => {
    const { repository: books, find } = repository();

    await books.search({ q: 'tolkie', limit: 20 });

    const clause = find.mock.calls[0][0].terms;
    expect(clause).toHaveProperty('$elemMatch');

    expect(clause).not.toHaveProperty('$gte');
    expect(clause).not.toHaveProperty('$lt');
  });

  it('requires every completed word and prefixes only the last', async () => {
    const { repository: books, find } = repository();

    await books.search({ q: 'The Lord of the Ri', limit: 20 });

    expect(find).toHaveBeenCalledWith(
      {
        $and: [
          { terms: 'the' },
          { terms: 'lord' },
          { terms: 'of' },
          { terms: { $elemMatch: { $gte: 'ri', $lt: 'ri￿' } } },
        ],
      },
      { projection: { terms: 0 } },
    );
  });

  it('treats a fully typed query as an exact match (a word is its own prefix)', async () => {
    const { repository: books, find } = repository();

    await books.search({ q: 'dune', limit: 20 });

    const filter = find.mock.calls[0][0];
    expect(filter).toEqual({
      terms: { $elemMatch: { $gte: 'dune', $lt: 'dune￿' } },
    });
  });

  it('matches a language against the array field directly', async () => {
    const { repository: books, find } = repository();

    await books.search({ language: 'eng', limit: 20 });

    expect(find).toHaveBeenCalledWith(
      { languages: 'eng' },
      { projection: { terms: 0 } },
    );
  });

  it.each([
    [
      'both bounds',
      { yearFrom: 1990, yearTo: 2000 },
      { $gte: 1990, $lte: 2000 },
    ],
    ['only a lower bound', { yearFrom: 1990 }, { $gte: 1990 }],
    ['only an upper bound', { yearTo: 2000 }, { $lte: 2000 }],
  ])('builds the year range from %s', async (_case, params, expected) => {
    const { repository: books, find } = repository();

    await books.search({ ...params, limit: 20 });

    expect(find).toHaveBeenCalledWith(
      { year: expected },
      { projection: { terms: 0 } },
    );
  });

  it('omits the year clause entirely when neither bound is set', async () => {
    const { repository: books, find } = repository();

    await books.search({ q: 'dune', limit: 20 });

    expect(find.mock.calls[0][0]).not.toHaveProperty('year');
  });

  it('combines every filter into one query', async () => {
    const { repository: books, find } = repository();

    await books.search({
      q: 'dune',
      language: 'eng',
      yearFrom: 1960,
      yearTo: 1970,
      limit: 20,
    });

    expect(find).toHaveBeenCalledWith(
      {
        terms: { $elemMatch: { $gte: 'dune', $lt: 'dune￿' } },
        languages: 'eng',
        year: { $gte: 1960, $lte: 1970 },
      },
      { projection: { terms: 0 } },
    );
  });

  it('keeps the term filter beside the keyset predicate, never inside it', async () => {
    const { repository: books, find } = repository();
    const boundary = new ObjectId();
    const cursor = Buffer.from(
      JSON.stringify([1990, { $oid: boundary.toHexString() }]),
      'utf8',
    ).toString('base64url');

    await books.search({ q: 'dune', limit: 20, cursor });

    expect(find).toHaveBeenCalledWith(
      {
        $and: [
          { terms: { $elemMatch: { $gte: 'dune', $lt: 'dune￿' } } },
          {
            $or: [
              { year: { $lt: 1990 } },
              { year: 1990, _id: { $gt: boundary } },
            ],
          },
        ],
      },
      { projection: { terms: 0 } },
    );
  });

  it('fetches limit + 1 rows to decide whether a next page exists', async () => {
    const { repository: books, limit } = repository();

    await books.search({ limit: 20 });

    expect(limit).toHaveBeenCalledWith(21);
  });
});

describe('BooksRepository.upsertBatch', () => {
  const book = {
    key: '/works/OL45804W',
    title: 'The Hobbit',
    authors: ['Tolkien'],
    year: 1937,
    languages: ['eng'],
    coverId: 42,
    editionCount: 7,
    ingestedAt: new Date('2026-07-25T10:00:00.000Z'),
  };

  it('upserts on the Open Library work key, which is what makes ingest idempotent', async () => {
    const { repository: books, bulkWrite } = repository();

    await books.upsertBatch([book]);

    expect(bulkWrite).toHaveBeenCalledWith(
      [
        {
          updateOne: {
            filter: { key: '/works/OL45804W' },
            update: expect.objectContaining({ $set: expect.any(Object) }),
            upsert: true,
          },
        },
      ],
      { ordered: false },
    );
  });

  it('sets ingestedAt only on insert, so a re-import reports zero modifications', async () => {
    const { repository: books, bulkWrite } = repository();

    await books.upsertBatch([book]);

    const update = bulkWrite.mock.calls[0][0][0].updateOne.update;
    expect(update.$setOnInsert).toEqual({ ingestedAt: book.ingestedAt });

    expect(update.$set).not.toHaveProperty('ingestedAt');
    expect(update.$set).toMatchObject({ key: book.key, title: book.title });
  });

  it('derives the search terms on write, so no document can miss its index keys', async () => {
    const { repository: books, bulkWrite } = repository();

    await books.upsertBatch([book]);

    const update = bulkWrite.mock.calls[0][0][0].updateOne.update;
    expect(update.$set.terms).toEqual(['the', 'hobbit', 'tolkien']);
  });
});
