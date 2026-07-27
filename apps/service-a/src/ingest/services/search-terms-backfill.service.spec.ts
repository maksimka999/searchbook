import { ObjectId } from 'mongodb';
import type { WithId } from 'mongodb';
import type {
  BookDocument,
  BooksRepository,
} from '../repositories/books.repository';
import { SearchTermsBackfillService } from './search-terms-backfill.service';

function book(id: ObjectId, title: string): WithId<BookDocument> {
  return {
    _id: id,
    key: `/works/${id.toHexString()}`,
    title,
    authors: [],
    year: 2000,
    languages: ['eng'],
    coverId: null,
    editionCount: 1,
    ingestedAt: new Date('2026-07-23T21:24:45.962Z'),
  } as unknown as WithId<BookDocument>;
}

function repo(pages: WithId<BookDocument>[][]): {
  books: BooksRepository;
  pageMissingTerms: jest.Mock;
  backfillTerms: jest.Mock;
} {
  const queue = [...pages];
  const pageMissingTerms = jest.fn().mockImplementation(() => {
    return Promise.resolve(queue.shift() ?? []);
  });
  const backfillTerms = jest
    .fn()
    .mockImplementation((batch: unknown[]) => Promise.resolve(batch.length));

  return {
    books: { pageMissingTerms, backfillTerms } as unknown as BooksRepository,
    pageMissingTerms,
    backfillTerms,
  };
}

describe('SearchTermsBackfillService', () => {
  it('repairs every page and reports the total', async () => {
    const first = [book(new ObjectId(), 'The Hobbit')];
    const second = [book(new ObjectId(), 'The Silmarillion')];
    const { books, backfillTerms } = repo([first, second]);

    await expect(new SearchTermsBackfillService(books).run()).resolves.toBe(2);
    expect(backfillTerms).toHaveBeenCalledTimes(2);
  });

  it('costs one empty query on a healthy collection', async () => {
    const { books, pageMissingTerms, backfillTerms } = repo([]);

    await expect(new SearchTermsBackfillService(books).run()).resolves.toBe(0);
    expect(pageMissingTerms).toHaveBeenCalledTimes(1);
    expect(backfillTerms).not.toHaveBeenCalled();
  });

  it('pages by the last `_id`, never by re-running the filter', async () => {
    const older = new ObjectId('66a1f2c34d5e6f708192a3b4');
    const newer = new ObjectId('66a1f2c34d5e6f708192a3b5');
    const { books, pageMissingTerms } = repo([
      [book(older, 'a'), book(newer, 'b')],
    ]);

    await new SearchTermsBackfillService(books).run();

    expect(pageMissingTerms).toHaveBeenNthCalledWith(
      1,
      null,
      expect.any(Number),
    );
    expect(pageMissingTerms).toHaveBeenNthCalledWith(
      2,
      newer,
      expect.any(Number),
    );
  });

  it('terminates on a book that still matches the filter after repair', async () => {
    const stubborn = book(new ObjectId(), 'a b');
    const { books, pageMissingTerms } = repo([]);

    (pageMissingTerms as jest.Mock).mockImplementation((afterId: unknown) =>
      Promise.resolve(afterId === null ? [stubborn] : []),
    );

    await expect(
      new SearchTermsBackfillService(books).run(),
    ).resolves.toBeGreaterThanOrEqual(0);
    expect(pageMissingTerms).toHaveBeenCalledTimes(2);
  });

  it('does not stop the service from booting when the repair fails', async () => {
    const { books, pageMissingTerms } = repo([]);
    (pageMissingTerms as jest.Mock).mockRejectedValue(
      new Error('mongo is away'),
    );

    await expect(
      new SearchTermsBackfillService(books).onApplicationBootstrap(),
    ).resolves.toBeUndefined();
  });
});
