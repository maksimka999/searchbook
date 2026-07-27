import {
  HttpClient,
  HttpContext,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Subscription } from 'rxjs';
import { CACHEABLE, cacheInterceptor } from './cache.interceptor';

const url = '/test/resource';

const cacheable = { context: new HttpContext().set(CACHEABLE, true) };

describe('cacheInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([cacheInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('serves a repeat request from cache without hitting the network', () => {
    const seen: unknown[] = [];

    http.get(url, cacheable).subscribe((body) => seen.push(body));
    backend.expectOne(url).flush({ value: 1 });

    http.get(url, cacheable).subscribe((body) => seen.push(body));
    backend.expectNone(url);

    expect(seen).toEqual([{ value: 1 }, { value: 1 }]);
  });

  it('de-duplicates concurrent requests into a single XHR', () => {
    const seen: unknown[] = [];

    http.get(url, cacheable).subscribe((body) => seen.push(body));
    http.get(url, cacheable).subscribe((body) => seen.push(body));

    backend.expectOne(url).flush({ value: 2 });
    expect(seen).toEqual([{ value: 2 }, { value: 2 }]);
  });

  it('cancels the request when the last subscriber unsubscribes', () => {
    const sub: Subscription = http.get(url, cacheable).subscribe();
    const req = backend.expectOne(url);

    sub.unsubscribe();

    expect(req.cancelled).toBe(true);
  });

  it('does not cache a cancelled request', () => {
    http.get(url, cacheable).subscribe().unsubscribe();
    backend.expectOne(url);

    http.get(url, cacheable).subscribe();
    backend.expectOne(url).flush({ value: 3 });
  });

  it('does not cache failures', () => {
    http.get(url, cacheable).subscribe({ error: () => undefined });
    backend
      .expectOne(url)
      .flush('boom', { status: 500, statusText: 'Server Error' });

    http.get(url, cacheable).subscribe({ error: () => undefined });
    backend
      .expectOne(url)
      .flush('boom', { status: 500, statusText: 'Server Error' });
  });

  it('leaves requests without the CACHEABLE context alone', () => {
    http.get(url).subscribe();
    backend.expectOne(url).flush({ value: 4 });

    http.get(url).subscribe();
    backend.expectOne(url).flush({ value: 4 });
  });
});
