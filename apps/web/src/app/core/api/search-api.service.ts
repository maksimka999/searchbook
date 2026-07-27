import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { coverUrl, type Book, type PaginatedResponse } from '@task/contracts';
import { Observable, map } from 'rxjs';
import { CACHEABLE } from '../http/cache.interceptor';
import { BookVm, SearchPage } from './book.models';
import { SEARCH_API_CONFIG } from './search-api.config';

type BookWire = Omit<Book, 'ingestedAt'> & { ingestedAt: string };

@Injectable({ providedIn: 'root' })
export class SearchApiService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(SEARCH_API_CONFIG);

  search(query: string, cursor?: string): Observable<SearchPage> {
    let params = new HttpParams()
      .set('q', query)
      .set('limit', this.config.pageSize);
    if (cursor) params = params.set('cursor', cursor);

    return this.http
      .get<PaginatedResponse<BookWire>>(`${this.config.baseUrl}/search`, {
        params,
        context: new HttpContext().set(CACHEABLE, true),
      })
      .pipe(
        map((page) => ({
          books: page.items.map(toBookVm),
          nextCursor: page.nextCursor,
        })),
      );
  }
}

function toBookVm(book: BookWire): BookVm {
  return {
    key: book.key,
    title: book.title,
    authors: book.authors,
    year: book.year === 0 ? null : book.year,
    coverUrl: book.coverId !== null ? coverUrl(book.coverId) : null,
  };
}
