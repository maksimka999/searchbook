import { QueryRecord } from './query-record';
import { rankSuggestions } from './rank-suggestions';

function rec(query: string, over: Partial<QueryRecord> = {}): QueryRecord {
  return {
    query,
    tokens: query.split(' ').filter((t) => t.length >= 2),
    resultCount: 10,
    exact: true,
    useCount: 1,
    lastUsedAt: 0,
    ...over,
  };
}

describe('rankSuggestions', () => {
  it('offers the most recent queries for empty input', () => {
    const records = [rec('dune'), rec('tolkien')];

    expect(rankSuggestions(records, '  ').map((r) => r.query)).toEqual([
      'dune',
      'tolkien',
    ]);
  });

  it('caps the recent list at eight as well', () => {
    const records = Array.from({ length: 20 }, (_, i) => rec(`query ${i}`));

    expect(rankSuggestions(records, '')).toHaveLength(8);
  });

  it('has nothing to offer before anything has been searched', () => {
    expect(rankSuggestions([], '')).toEqual([]);
  });

  it('ranks query-prefix over token-prefix over substring', () => {
    const records = [
      rec('apache spark'),
      rec('africa'),
      rec('the rivers'),
      rec('rise of empires'),
    ];
    const out = rankSuggestions(records, 'ri').map((r) => r.query);
    expect(out).toEqual(['rise of empires', 'the rivers', 'africa']);
    expect(out).not.toContain('apache spark');
  });

  it('breaks weight ties by useCount then recency', () => {
    const records = [
      rec('dune messiah', { useCount: 1, lastUsedAt: 100 }),
      rec('dune part two', { useCount: 5, lastUsedAt: 50 }),
      rec('dune saga', { useCount: 1, lastUsedAt: 900 }),
    ];
    const out = rankSuggestions(records, 'dune').map((r) => r.query);

    expect(out).toEqual(['dune part two', 'dune saga', 'dune messiah']);
  });

  it('excludes the exact current input', () => {
    const out = rankSuggestions([rec('dune'), rec('dune messiah')], 'dune').map(
      (r) => r.query,
    );
    expect(out).toEqual(['dune messiah']);
  });

  it('caps the list at eight', () => {
    const records = Array.from({ length: 20 }, (_, i) => rec(`query ${i}`));
    expect(rankSuggestions(records, 'query')).toHaveLength(8);
  });

  it('matches on a contained word (word breakdown)', () => {
    const out = rankSuggestions([rec('the lord of the rings')], 'rings').map(
      (r) => r.query,
    );
    expect(out).toEqual(['the lord of the rings']);
  });
});
