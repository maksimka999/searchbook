import type { Book } from '@task/contracts';
import { z } from 'zod';

export interface DatasetRecord {
  key: string;
  title: string;
  authors: string[];
  year: number | null;
  languages: string[];
  coverId: number | null;
  editionCount: number;
}

export const DATASET_COLUMNS = [
  'key',
  'title',
  'authors',
  'year',
  'languages',
  'coverId',
  'editionCount',
] as const;

export const LIST_SEPARATOR = '; ';

const stringList = z
  .union([z.array(z.string()), z.string(), z.null(), z.undefined()])
  .transform((value): string[] => {
    if (Array.isArray(value)) return value.filter((item) => item.length > 0);
    if (typeof value === 'string') {
      return value
        .split(/[;,]/)
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
    }
    return [];
  });

const optionalInt = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((value): number | null => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
  });

const rawRecordSchema = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  authors: stringList.optional(),
  author_name: stringList.optional(),
  year: optionalInt.optional(),
  first_publish_year: optionalInt.optional(),
  languages: stringList.optional(),
  language: stringList.optional(),
  coverId: optionalInt.optional(),
  cover_i: optionalInt.optional(),
  editionCount: optionalInt.optional(),
  edition_count: optionalInt.optional(),
});

export type NormalizeResult =
  { ok: true; book: Book } | { ok: false; error: string };

export function normalizeBook(
  raw: unknown,
  now: Date = new Date(),
): NormalizeResult {
  const parsed = rawRecordSchema.safeParse(raw);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues
        .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
        .join('; '),
    };
  }

  const record = parsed.data;

  return {
    ok: true,
    book: {
      key: record.key,
      title: record.title,
      authors: firstNonEmpty(record.authors, record.author_name),
      year: record.year ?? record.first_publish_year ?? 0,
      languages: firstNonEmpty(record.languages, record.language),
      coverId: record.coverId ?? record.cover_i ?? null,
      editionCount: record.editionCount ?? record.edition_count ?? 0,
      ingestedAt: now,
    },
  };
}

const MAX_TERMS = 24;

const MIN_TERM_LENGTH = 2;

const TERM_SEPARATOR = /[^\p{L}\p{N}]+/u;

export function searchTerms(book: Book): string[] {
  const terms = new Set<string>();

  for (const source of [book.title, ...book.authors]) {
    for (const raw of source.toLowerCase().split(TERM_SEPARATOR)) {
      if (raw.length < MIN_TERM_LENGTH) continue;
      terms.add(raw);
      if (terms.size >= MAX_TERMS) return [...terms];
    }
  }

  return [...terms];
}

export function toDatasetRecord(book: Book): DatasetRecord {
  return {
    key: book.key,
    title: book.title,
    authors: book.authors,
    year: book.year === 0 ? null : book.year,
    languages: book.languages,
    coverId: book.coverId,
    editionCount: book.editionCount,
  };
}

function firstNonEmpty(...candidates: (string[] | undefined)[]): string[] {
  return (
    candidates.find((candidate) => candidate && candidate.length > 0) ?? []
  );
}
