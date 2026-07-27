import { normalizeBook, searchTerms, toDatasetRecord } from './dataset-record';

const now = new Date('2026-07-25T10:00:00.000Z');

function bookOf(raw: unknown) {
  const result = normalizeBook(raw, now);
  if (!result.ok) throw new Error(`expected success, got: ${result.error}`);
  return result.book;
}

describe('normalizeBook', () => {
  it('accepts the canonical shape', () => {
    expect(
      bookOf({
        key: '/works/OL45804W',
        title: 'The Hobbit',
        authors: ['J. R. R. Tolkien'],
        year: 1937,
        languages: ['eng'],
        coverId: 6979861,
        editionCount: 120,
      }),
    ).toEqual({
      key: '/works/OL45804W',
      title: 'The Hobbit',
      authors: ['J. R. R. Tolkien'],
      year: 1937,
      languages: ['eng'],
      coverId: 6979861,
      editionCount: 120,
      ingestedAt: now,
    });
  });

  it('accepts a raw Open Library document unchanged', () => {
    expect(
      bookOf({
        key: '/works/OL45804W',
        title: 'The Hobbit',
        author_name: ['J. R. R. Tolkien'],
        first_publish_year: 1937,
        language: ['eng', 'ger'],
        cover_i: 6979861,
        edition_count: 120,
      }),
    ).toMatchObject({
      authors: ['J. R. R. Tolkien'],
      year: 1937,
      languages: ['eng', 'ger'],
      coverId: 6979861,
      editionCount: 120,
    });
  });

  it('prefers the canonical field when a record carries both vocabularies', () => {
    expect(
      bookOf({ key: 'k', title: 't', year: 1990, first_publish_year: 1888 })
        .year,
    ).toBe(1990);
  });

  it('stores a missing year as 0 rather than null', () => {
    expect(bookOf({ key: 'k', title: 't' }).year).toBe(0);
    expect(bookOf({ key: 'k', title: 't', year: null }).year).toBe(0);
  });

  it('splits spreadsheet list cells back into arrays', () => {
    expect(
      bookOf({
        key: 'k',
        title: 't',
        authors: 'Tolkien; Lewis',
        languages: 'eng, ger',
      }),
    ).toMatchObject({
      authors: ['Tolkien', 'Lewis'],
      languages: ['eng', 'ger'],
    });
  });

  it('drops empty entries from list values', () => {
    expect(
      bookOf({
        key: 'k',
        title: 't',
        authors: ['Tolkien', ''],
        languages: 'eng;;ger',
      }),
    ).toMatchObject({
      authors: ['Tolkien'],
      languages: ['eng', 'ger'],
    });
  });

  it('defaults absent optional fields instead of leaving them undefined', () => {
    expect(bookOf({ key: 'k', title: 't' })).toMatchObject({
      authors: [],
      languages: [],
      coverId: null,
      editionCount: 0,
    });
  });

  it('coerces numeric strings from spreadsheet cells', () => {
    expect(
      bookOf({ key: 'k', title: 't', year: '1937', editionCount: '120' }),
    ).toMatchObject({
      year: 1937,
      editionCount: 120,
    });
  });

  it('treats an unparseable number as absent rather than NaN', () => {
    expect(bookOf({ key: 'k', title: 't', year: 'circa 1937' }).year).toBe(0);
  });

  it.each([
    ['a missing key', { title: 't' }],
    ['an empty key', { key: '', title: 't' }],
    ['a missing title', { key: 'k' }],
    ['an empty title', { key: 'k', title: '' }],
    ['a non-object record', 'a line of garbage'],
    ['null', null],
  ])('returns a failure for %s instead of throwing', (_case, raw) => {
    const result = normalizeBook(raw, now);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
  });

  it('names the offending field in the failure reason', () => {
    const result = normalizeBook({ key: 'k' }, now);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('title');
  });
});

describe('toDatasetRecord', () => {
  it('round-trips through normalization unchanged', () => {
    const original = {
      key: '/works/OL45804W',
      title: 'The Hobbit',
      authors: ['Tolkien'],
      year: 1937,
      languages: ['eng'],
      coverId: 42,
      editionCount: 7,
    };

    expect(toDatasetRecord(bookOf(original))).toEqual(original);
  });

  it('writes the 0 sentinel back out as null', () => {
    expect(toDatasetRecord(bookOf({ key: 'k', title: 't' })).year).toBeNull();
  });
});

describe('searchTerms', () => {
  it('lowercases the words of title and authors', () => {
    expect(
      searchTerms(
        bookOf({
          key: 'k',
          title: 'The Hobbit',
          authors: ['J. R. R. Tolkien'],
        }),
      ),
    ).toEqual(['the', 'hobbit', 'tolkien']);
  });

  it('drops words shorter than the API floor, which can never be matched', () => {
    expect(searchTerms(bookOf({ key: 'k', title: 'A I of Dune' }))).toEqual([
      'of',
      'dune',
    ]);
  });

  it('splits on punctuation and any non-alphanumeric character', () => {
    expect(
      searchTerms(bookOf({ key: 'k', title: 'Nineteen Eighty-Four: A Novel' })),
    ).toEqual(['nineteen', 'eighty', 'four', 'novel']);
  });

  it('keeps non-latin scripts intact', () => {
    expect(searchTerms(bookOf({ key: 'k', title: 'Война и мир' }))).toEqual([
      'война',
      'мир',
    ]);
  });

  it('deduplicates repeated words', () => {
    expect(
      searchTerms(
        bookOf({ key: 'k', title: 'The Lord of the Rings', authors: ['Lord'] }),
      ),
    ).toEqual(['the', 'lord', 'of', 'rings']);
  });

  it('caps the term array so one pathological title cannot bloat the index', () => {
    const title = Array.from({ length: 100 }, (_, i) => `word${i}`).join(' ');

    expect(searchTerms(bookOf({ key: 'k', title })).length).toBeLessThanOrEqual(
      24,
    );
  });
});
