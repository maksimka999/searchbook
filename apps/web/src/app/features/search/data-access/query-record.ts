export interface QueryRecord {
  query: string;

  tokens: string[];

  resultCount: number;

  exact: boolean;

  useCount: number;
  lastUsedAt: number;
}

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase();
}

export function tokenize(query: string): string[] {
  const seen = new Set<string>();
  for (const raw of query.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length >= 2) seen.add(raw);
  }
  return [...seen];
}
