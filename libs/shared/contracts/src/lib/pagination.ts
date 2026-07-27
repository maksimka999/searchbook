export interface PaginatedResponse<T> {
  items: T[];

  nextCursor: string | null;
}

export interface PaginationParams {
  limit: number;
  cursor?: string;
}
