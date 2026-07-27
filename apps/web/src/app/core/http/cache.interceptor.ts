import {
  HttpContextToken,
  HttpEvent,
  HttpHandlerFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, finalize, of, share, tap } from 'rxjs';
import { ResponseCacheService } from './response-cache.service';

export const CACHEABLE = new HttpContextToken<boolean>(() => false);

export function cacheInterceptor(
  req: HttpRequest<unknown>,
  next: HttpHandlerFn,
): Observable<HttpEvent<unknown>> {
  if (req.method !== 'GET' || !req.context.get(CACHEABLE)) {
    return next(req);
  }

  const cache = inject(ResponseCacheService);
  const key = req.urlWithParams;

  const hit = cache.get(key);
  if (hit) return of(hit);

  const pending = cache.pending(key);
  if (pending) return pending;

  const request$ = next(req).pipe(
    tap((event) => {
      if (event instanceof HttpResponse) cache.set(key, event);
    }),
    finalize(() => cache.release(key)),
    share(),
  );

  cache.track(key, request$);
  return request$;
}
