import type { IndexDeclaration } from '@task/mongo';

export const COLLECTIONS = {
  books: 'books',
  jobs: 'ingest_jobs',
  deadLetters: 'ingest_dead_letters',
} as const;

export const INGEST_INDEXES: IndexDeclaration[] = [
  {
    collection: COLLECTIONS.books,
    spec: { key: 1 },
    options: { unique: true, name: 'books_key_unique' },
  },
  {
    collection: COLLECTIONS.jobs,
    spec: { status: 1 },
    options: { name: 'jobs_status' },
  },
  {
    collection: COLLECTIONS.jobs,
    spec: { active: 1 },
    options: { name: 'jobs_active_unique', unique: true, sparse: true },
  },
  {
    collection: COLLECTIONS.deadLetters,
    spec: { jobId: 1, ts: -1 },
    options: { name: 'dead_letters_by_job' },
  },
];
