import { HttpEvent, HttpResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

const TTL_MS = 60 * 1000;

const MAX_ENTRIES = 50;

interface CacheEntry {
  expires: number;
  response: HttpResponse<unknown>;
}

@Injectable({ providedIn: 'root' })
export class ResponseCacheService {
  private readonly entries = new Map<string, CacheEntry>();

  private readonly inFlight = new Map<string, Observable<HttpEvent<unknown>>>();

  get(key: string): HttpResponse<unknown> | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;

    if (hit.expires <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }

    this.entries.delete(key);
    this.entries.set(key, hit);
    return hit.response;
  }

  set(key: string, response: HttpResponse<unknown>): void {
    this.entries.set(key, { expires: Date.now() + TTL_MS, response });
    if (this.entries.size > MAX_ENTRIES) {
      const lru = this.entries.keys().next().value;
      if (lru !== undefined) this.entries.delete(lru);
    }
  }

  pending(key: string): Observable<HttpEvent<unknown>> | undefined {
    return this.inFlight.get(key);
  }

  track(key: string, request$: Observable<HttpEvent<unknown>>): void {
    this.inFlight.set(key, request$);
  }

  release(key: string): void {
    this.inFlight.delete(key);
  }
}
