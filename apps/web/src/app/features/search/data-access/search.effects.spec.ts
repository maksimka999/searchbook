import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, throwError } from 'rxjs';
import { TestScheduler } from 'rxjs/testing';
import { SearchApiService } from '../../../core/api/search-api.service';
import { BookVm, SearchPage } from '../../../core/api/book.models';
import { QueriesActions } from './queries.actions';
import { SearchActions } from './search.actions';
import { DEBOUNCE_MS } from './search.constants';
import { SearchEffects } from './search.effects';
import {
  initialState,
  SEARCH_FEATURE_KEY,
  SearchState,
} from './search.reducer';

describe('SearchEffects', () => {
  const book = (key: string): BookVm => ({
    key,
    title: key,
    authors: [],
    year: null,
    coverUrl: null,
  });

  const page = (
    books: BookVm[],
    nextCursor: string | null = 'cursor-2',
  ): SearchPage => ({
    books,
    nextCursor,
  });

  function setup(options: {
    actions$: Observable<unknown>;
    search?: jest.Mock;
    state?: Partial<SearchState>;
  }): { effects: SearchEffects; search: jest.Mock } {
    const search = options.search ?? jest.fn(() => of(page([book('a')])));

    TestBed.configureTestingModule({
      providers: [
        SearchEffects,
        provideMockActions(() => options.actions$ as Observable<never>),
        provideMockStore({
          initialState: {
            [SEARCH_FEATURE_KEY]: { ...initialState, ...options.state },
          },
        }),
        { provide: SearchApiService, useValue: { search } },
      ],
    });

    TestBed.inject(MockStore);

    return { effects: TestBed.inject(SearchEffects), search };
  }

  function scheduler(): TestScheduler {
    return new TestScheduler((actual, expected) =>
      expect(actual).toEqual(expected),
    );
  }

  afterEach(() => TestBed.resetTestingModule());

  describe('search$', () => {
    it('debounces typing into a single request for the last value', () => {
      scheduler().run(({ hot, expectObservable, flush }) => {
        const actions$ = hot('a 50ms b 50ms c', {
          a: SearchActions.queryChanged({ query: 'to' }),
          b: SearchActions.queryChanged({ query: 'tol' }),
          c: SearchActions.queryChanged({ query: 'tolkien' }),
        });
        const { effects, search } = setup({ actions$ });

        expectObservable(effects.search$).toBe(`${102 + DEBOUNCE_MS}ms s`, {
          s: SearchActions.searchSucceeded({
            query: 'tolkien',
            books: [book('a')],
            nextCursor: 'cursor-2',
          }),
        });

        flush();
        expect(search).toHaveBeenCalledTimes(1);
        expect(search).toHaveBeenCalledWith('tolkien');
      });
    });

    it('normalizes the query before it reaches the network', () => {
      scheduler().run(({ hot, expectObservable, flush }) => {
        const actions$ = hot('a', {
          a: SearchActions.queryChanged({ query: '  Tolkien  ' }),
        });
        const { effects, search } = setup({ actions$ });

        expectObservable(effects.search$).toBe(`${DEBOUNCE_MS}ms s`, {
          s: SearchActions.searchSucceeded({
            query: 'tolkien',
            books: [book('a')],
            nextCursor: 'cursor-2',
          }),
        });

        flush();
        expect(search).toHaveBeenCalledWith('tolkien');
      });
    });

    it('reports a query that normalizes to the previous one instead of dropping it', () => {
      scheduler().run(({ hot, expectObservable, flush }) => {
        const actions$ = hot(`a ${DEBOUNCE_MS + 10}ms b`, {
          a: SearchActions.queryChanged({ query: 'tolkien' }),
          b: SearchActions.queryChanged({ query: 'tolkien ' }),
        });
        const { effects, search } = setup({ actions$ });

        expectObservable(effects.search$).toBe(
          `${DEBOUNCE_MS}ms s ${DEBOUNCE_MS + 10}ms k`,
          {
            s: SearchActions.searchSucceeded({
              query: 'tolkien',
              books: [book('a')],
              nextCursor: 'cursor-2',
            }),
            k: SearchActions.searchSkipped(),
          },
        );

        flush();
        expect(search).toHaveBeenCalledTimes(1);
      });
    });

    it('emits an outcome for a typo undone inside the debounce window', () => {
      scheduler().run(({ hot, expectObservable, flush }) => {
        const actions$ = hot(`a ${DEBOUNCE_MS + 10}ms b 9ms c`, {
          a: SearchActions.queryChanged({ query: 'tolkien' }),
          b: SearchActions.queryChanged({ query: 'tolkienx' }),
          c: SearchActions.queryChanged({ query: 'tolkien' }),
        });
        const { effects, search } = setup({ actions$ });

        expectObservable(effects.search$).toBe(
          `${DEBOUNCE_MS}ms s ${DEBOUNCE_MS + 20}ms k`,
          {
            s: SearchActions.searchSucceeded({
              query: 'tolkien',
              books: [book('a')],
              nextCursor: 'cursor-2',
            }),
            k: SearchActions.searchSkipped(),
          },
        );

        flush();

        expect(search).toHaveBeenCalledTimes(1);
        expect(search).toHaveBeenCalledWith('tolkien');
      });
    });

    it('clears results instead of searching below the minimum length', () => {
      scheduler().run(({ hot, expectObservable, flush }) => {
        const actions$ = hot('a', {
          a: SearchActions.queryChanged({ query: 't' }),
        });
        const { effects, search } = setup({ actions$ });

        expectObservable(effects.search$).toBe(`${DEBOUNCE_MS}ms s`, {
          s: SearchActions.resultsCleared(),
        });

        flush();
        expect(search).not.toHaveBeenCalled();
      });
    });

    it('runs a picked suggestion immediately, bypassing the debounce', () => {
      scheduler().run(({ hot, expectObservable }) => {
        const actions$ = hot('a', {
          a: SearchActions.suggestionPicked({ query: 'tolkien' }),
        });
        const { effects } = setup({ actions$ });

        expectObservable(effects.search$).toBe('s', {
          s: SearchActions.searchSucceeded({
            query: 'tolkien',
            books: [book('a')],
            nextCursor: 'cursor-2',
          }),
        });
      });
    });

    it('re-runs the same query on a repeated pick — that is what the retry button is', () => {
      scheduler().run(({ hot, flush }) => {
        const actions$ = hot('a 9ms b', {
          a: SearchActions.suggestionPicked({ query: 'tolkien' }),
          b: SearchActions.suggestionPicked({ query: 'tolkien' }),
        });
        const { effects, search } = setup({ actions$ });

        effects.search$.subscribe();
        flush();

        expect(search).toHaveBeenCalledTimes(2);
      });
    });

    it('maps a failure to searchFailed instead of killing the effect', () => {
      scheduler().run(({ hot, expectObservable }) => {
        const actions$ = hot('a', {
          a: SearchActions.suggestionPicked({ query: 'tolkien' }),
        });
        const { effects } = setup({
          actions$,
          search: jest.fn(() => throwError(() => new Error('Network error'))),
        });

        expectObservable(effects.search$).toBe('s', {
          s: SearchActions.searchFailed({ error: 'Network error' }),
        });
      });
    });
  });

  describe('nextPage$', () => {
    const loaded: Partial<SearchState> = {
      query: 'tolkien',
      activeQuery: 'tolkien',
      cursor: 'cursor-2',
    };

    it('pages the query the results belong to, not whatever is in the input', () => {
      scheduler().run(({ hot, flush }) => {
        const actions$ = hot('a', { a: SearchActions.nextPageRequested() });
        const { effects, search } = setup({
          actions$,
          state: { ...loaded, query: 'terry pratchett' },
        });

        effects.nextPage$.subscribe();
        flush();

        expect(search).toHaveBeenCalledWith('tolkien', 'cursor-2');
      });
    });

    it('stamps the page with the query it was requested for', () => {
      scheduler().run(({ hot, cold, expectObservable }) => {
        const actions$ = hot('a', { a: SearchActions.nextPageRequested() });
        const { effects } = setup({
          actions$,
          state: { ...loaded, query: 'terry pratchett' },
          search: jest.fn(() => cold('(r|)', { r: page([book('b')], null) })),
        });

        expectObservable(effects.nextPage$).toBe('a', {
          a: SearchActions.pageSucceeded({
            query: 'tolkien',
            books: [book('b')],
            nextCursor: null,
          }),
        });
      });
    });

    it('ignores a burst while a page is already in flight (exhaustMap)', () => {
      scheduler().run(({ hot, cold, flush }) => {
        const actions$ = hot('aaa', { a: SearchActions.nextPageRequested() });
        const { effects, search } = setup({
          actions$,
          state: loaded,
          search: jest.fn(() => cold('20ms (r|)', { r: page([book('b')]) })),
        });

        effects.nextPage$.subscribe();
        flush();

        expect(search).toHaveBeenCalledTimes(1);
      });
    });

    it('does not fire when there is nothing more to load', () => {
      scheduler().run(({ hot, flush }) => {
        const actions$ = hot('a', { a: SearchActions.nextPageRequested() });
        const { effects, search } = setup({
          actions$,
          state: { ...loaded, cursor: null },
        });

        effects.nextPage$.subscribe();
        flush();

        expect(search).not.toHaveBeenCalled();
      });
    });

    it('does not fire while the first page of a new query is still loading', () => {
      scheduler().run(({ hot, flush }) => {
        const actions$ = hot('a', { a: SearchActions.nextPageRequested() });
        const { effects, search } = setup({
          actions$,
          state: { ...loaded, loading: true },
        });

        effects.nextPage$.subscribe();
        flush();

        expect(search).not.toHaveBeenCalled();
      });
    });
  });

  describe('recordQuery$', () => {
    it('records a query that returned results, with its word breakdown', () => {
      scheduler().run(({ hot, expectObservable }) => {
        jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

        const actions$ = hot('a', {
          a: SearchActions.searchSucceeded({
            query: 'lord of the rings',
            books: [book('a'), book('b')],
            nextCursor: null,
          }),
        });
        const { effects } = setup({ actions$ });

        expectObservable(effects.recordQuery$).toBe('a', {
          a: QueriesActions.queryRecorded({
            query: 'lord of the rings',
            tokens: ['lord', 'of', 'the', 'rings'],
            resultCount: 2,
            exact: true,
            at: 1_700_000_000_000,
          }),
        });
      });
    });

    it('ignores a query that returned nothing — only meaningful queries are stored', () => {
      scheduler().run(({ hot, expectObservable }) => {
        const actions$ = hot('a', {
          a: SearchActions.searchSucceeded({
            query: 'asdkjhasd',
            books: [],
            nextCursor: null,
          }),
        });
        const { effects } = setup({ actions$ });

        expectObservable(effects.recordQuery$).toBe('');
      });
    });
  });
});
