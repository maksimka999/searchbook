import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { PaginatedResponse } from '@task/contracts';
import { SearchPage } from './book.models';
import { SEARCH_API_CONFIG, SEARCH_API_DEFAULTS } from './search-api.config';
import { SearchApiService } from './search-api.service';

function bookDoc(over: Partial<Record<string, unknown>> = {}) {
  return {
    key: '/works/OL45804W',
    title: 'The Hobbit',
    authors: ['J. R. R. Tolkien'],
    year: 1937,
    languages: ['eng'],
    coverId: 6979861,
    editionCount: 120,
    ingestedAt: '2026-07-24T09:15:00.000Z',
    ...over,
  };
}

describe('SearchApiService', () => {
  let api: SearchApiService;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(SearchApiService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  describe('request', () => {
    it('calls service A on a relative path, so the browser stays same-origin', () => {
      api.search('tolkien').subscribe();

      const req = backend.expectOne(
        (r) => r.url === `${SEARCH_API_DEFAULTS.baseUrl}/search`,
      );
      expect(req.request.method).toBe('GET');

      expect(req.request.url.startsWith('http')).toBe(false);
    });

    it('sends the query and the page size, and omits the cursor on the first page', () => {
      api.search('tolkien').subscribe();

      const { params } = backend.expectOne((r) =>
        r.url.endsWith('/search'),
      ).request;
      expect(params.get('q')).toBe('tolkien');
      expect(params.get('limit')).toBe(String(SEARCH_API_DEFAULTS.pageSize));

      expect(params.has('cursor')).toBe(false);
    });

    it('passes the cursor back verbatim for the next page', () => {
      api.search('tolkien', 'WzE5MzcsIjY2YSJd').subscribe();

      const { params } = backend.expectOne((r) =>
        r.url.endsWith('/search'),
      ).request;
      expect(params.get('cursor')).toBe('WzE5MzcsIjY2YSJd');
    });

    it('honours an overridden config instead of hardcoding the endpoint', () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          {
            provide: SEARCH_API_CONFIG,
            useValue: { baseUrl: '/elsewhere', pageSize: 5 },
          },
        ],
      });

      TestBed.inject(SearchApiService).search('tolkien').subscribe();
      const controller = TestBed.inject(HttpTestingController);

      const req = controller.expectOne((r) => r.url === '/elsewhere/search');
      expect(req.request.params.get('limit')).toBe('5');
      controller.verify();
    });
  });

  describe('response mapping', () => {
    function respond(body: PaginatedResponse<never>): SearchPage | undefined {
      let page: SearchPage | undefined;
      api.search('tolkien').subscribe((result) => (page = result));
      backend.expectOne((r) => r.url.endsWith('/search')).flush(body);
      return page;
    }

    it('projects the stored document onto the lean view model', () => {
      const page = respond({ items: [bookDoc()], nextCursor: 'next' } as never);

      expect(page?.books).toEqual([
        {
          key: '/works/OL45804W',
          title: 'The Hobbit',
          authors: ['J. R. R. Tolkien'],
          year: 1937,
          coverUrl: 'https://covers.openlibrary.org/b/id/6979861-M.jpg',
        },
      ]);
    });

    it('translates the year-0 sentinel back to null', () => {
      const page = respond({
        items: [bookDoc({ year: 0 })],
        nextCursor: null,
      } as never);

      expect(page?.books[0].year).toBeNull();
    });

    it('leaves a book without a cover with no URL', () => {
      const page = respond({
        items: [bookDoc({ coverId: null })],
        nextCursor: null,
      } as never);

      expect(page?.books[0].coverUrl).toBeNull();
    });

    it('forwards the cursor, including the null that ends the list', () => {
      expect(
        respond({ items: [], nextCursor: null } as never)?.nextCursor,
      ).toBeNull();
      expect(
        respond({ items: [], nextCursor: 'more' } as never)?.nextCursor,
      ).toBe('more');
    });
  });

  it('lets a failure through for the interceptors to normalize', () => {
    let failure: unknown;
    api.search('tolkien').subscribe({ error: (error) => (failure = error) });

    backend
      .expectOne((r) => r.url.endsWith('/search'))
      .flush('Malformed pagination cursor', {
        status: 400,
        statusText: 'Bad Request',
      });

    expect(failure).toBeInstanceOf(HttpErrorResponse);
  });
});
