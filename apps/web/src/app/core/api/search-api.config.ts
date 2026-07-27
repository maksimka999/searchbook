import { InjectionToken } from '@angular/core';

export interface SearchApiConfig {
  baseUrl: string;

  pageSize: number;
}

export const SEARCH_API_DEFAULTS: SearchApiConfig = {
  baseUrl: '/api/a',
  pageSize: 40,
};

export const SEARCH_API_CONFIG = new InjectionToken<SearchApiConfig>(
  'SEARCH_API_CONFIG',
  {
    providedIn: 'root',
    factory: () => SEARCH_API_DEFAULTS,
  },
);
