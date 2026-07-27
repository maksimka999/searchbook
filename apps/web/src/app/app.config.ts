import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  isDevMode,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';
import { provideStoreDevtools } from '@ngrx/store-devtools';
import { appRoutes } from './app.routes';
import { cacheInterceptor } from './core/http/cache.interceptor';
import { errorInterceptor } from './core/http/error.interceptor';
import { retryInterceptor } from './core/http/retry.interceptor';
import { SearchEffects } from './features/search/data-access/search.effects';
import { metaReducers, rootReducers } from './store';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes),
    provideHttpClient(
      withInterceptors([errorInterceptor, cacheInterceptor, retryInterceptor]),
    ),
    provideStore(rootReducers, {
      metaReducers,
      runtimeChecks: {
        strictStateImmutability: isDevMode(),
        strictActionImmutability: isDevMode(),
        strictStateSerializability: isDevMode(),
        strictActionSerializability: isDevMode(),
      },
    }),
    provideEffects(SearchEffects),
    ...(isDevMode()
      ? [provideStoreDevtools({ maxAge: 25, connectInZone: false })]
      : []),
  ],
};
