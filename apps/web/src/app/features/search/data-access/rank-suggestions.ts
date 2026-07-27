import { QueryRecord } from './query-record';

const MAX_SUGGESTIONS = 8;

export function rankSuggestions(
  records: readonly QueryRecord[],
  input: string,
): QueryRecord[] {
  const needle = input.trim().toLowerCase();
  if (needle.length === 0) return records.slice(0, MAX_SUGGESTIONS);

  const scored: { record: QueryRecord; weight: number }[] = [];
  for (const record of records) {
    if (record.query === needle) continue;
    const weight = score(record, needle);
    if (weight > 0) scored.push({ record, weight });
  }

  scored.sort(
    (a, b) =>
      b.weight - a.weight ||
      b.record.useCount - a.record.useCount ||
      b.record.lastUsedAt - a.record.lastUsedAt,
  );

  return scored.slice(0, MAX_SUGGESTIONS).map((entry) => entry.record);
}

function score(record: QueryRecord, needle: string): number {
  if (record.query.startsWith(needle)) return 3;
  if (record.tokens.some((token) => token.startsWith(needle))) return 2;
  if (record.query.includes(needle)) return 1;
  return 0;
}
