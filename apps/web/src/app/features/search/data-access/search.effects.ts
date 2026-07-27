import { inject, Injectable } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { concatLatestFrom } from '@ngrx/operators';
import { Store } from '@ngrx/store';
import {
  debounceTime,
  exhaustMap,
  filter,
  map,
  merge,
  of,
  scan,
  switchMap,
} from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SearchApiService } from '../../../core/api/search-api.service';
import { toMessage } from '../../../core/http/http-error';
import { QueriesActions } from './queries.actions';
import { normalizeQuery, tokenize } from './query-record';
import { SearchActions } from './search.actions';
import { DEBOUNCE_MS, MIN_QUERY_LENGTH } from './search.constants';
import { selectSearchState } from './search.selectors';

interface DebouncedQuery {
  query: string;
  repeat: boolean;
  seen: boolean;
}

const NO_QUERY_YET: DebouncedQuery = { query: '', repeat: false, seen: false };

@Injectable()
export class SearchEffects {
  private readonly actions$ = inject(Actions);
  private readonly store = inject(Store);
  private readonly api = inject(SearchApiService);

  readonly search$ = createEffect(() => {
    const typed$ = this.actions$.pipe(
      ofType(SearchActions.queryChanged),
      map(({ query }) => normalizeQuery(query)),
      debounceTime(DEBOUNCE_MS),
      scan(
        (previous: DebouncedQuery, query): DebouncedQuery => ({
          query,
          repeat: previous.seen && previous.query === query,
          seen: true,
        }),
        NO_QUERY_YET,
      ),
    );
    const picked$ = this.actions$.pipe(
      ofType(SearchActions.suggestionPicked),
      map((action): DebouncedQuery => ({
        query: normalizeQuery(action.query),
        repeat: false,
        seen: true,
      })),
    );

    return merge(typed$, picked$).pipe(
      switchMap(({ query, repeat }) => {
        if (repeat) return of(SearchActions.searchSkipped());

        return query.length < MIN_QUERY_LENGTH
          ? of(SearchActions.resultsCleared())
          : this.api.search(query).pipe(
              map(({ books, nextCursor }) =>
                SearchActions.searchSucceeded({ query, books, nextCursor }),
              ),
              catchError((error) =>
                of(SearchActions.searchFailed({ error: toMessage(error) })),
              ),
            );
      }),
    );
  });

  readonly nextPage$ = createEffect(() =>
    this.actions$.pipe(
      ofType(SearchActions.nextPageRequested),
      concatLatestFrom(() => this.store.select(selectSearchState)),
      filter(([, state]) => state.cursor !== null && !state.loading),
      exhaustMap(([, state]) =>
        this.api.search(state.activeQuery, state.cursor as string).pipe(
          map(({ books, nextCursor }) =>
            SearchActions.pageSucceeded({
              query: state.activeQuery,
              books,
              nextCursor,
            }),
          ),
          catchError((error) =>
            of(SearchActions.pageFailed({ error: toMessage(error) })),
          ),
        ),
      ),
    ),
  );

  readonly recordQuery$ = createEffect(() =>
    this.actions$.pipe(
      ofType(SearchActions.searchSucceeded),
      filter(({ books }) => books.length > 0),
      map(({ query, books, nextCursor }) =>
        QueriesActions.queryRecorded({
          query,
          tokens: tokenize(query),
          resultCount: books.length,
          exact: nextCursor === null,
          at: Date.now(),
        }),
      ),
    ),
  );
}
