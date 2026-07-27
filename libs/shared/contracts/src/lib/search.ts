import type { PaginationParams } from './pagination';

export interface BookSearchParams extends PaginationParams {
  q?: string;

  language?: string;
  yearFrom?: number;
  yearTo?: number;
}
