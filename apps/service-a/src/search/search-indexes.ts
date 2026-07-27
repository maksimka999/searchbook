import type { IndexDeclaration } from '@task/mongo';
import { COLLECTIONS } from '../ingest/collections';

export const SEARCH_INDEXES: IndexDeclaration[] = [
  {
    collection: COLLECTIONS.books,
    spec: { terms: 1, year: -1, _id: 1 },
    options: { name: 'books_terms_year_id' },
  },
  {
    collection: COLLECTIONS.books,
    spec: { year: -1, _id: 1 },
    options: { name: 'books_year_id' },
  },
  {
    collection: COLLECTIONS.books,
    spec: { languages: 1, year: -1, _id: 1 },
    options: { name: 'books_lang_year_id' },
  },
];
