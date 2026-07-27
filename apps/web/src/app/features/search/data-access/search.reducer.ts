import { createEntityAdapter, EntityState } from '@ngrx/entity';
import { createFeature, createReducer, on } from '@ngrx/store';
import { BookVm } from '../../../core/api/book.models';
import { normalizeQuery } from './query-record';
import { SearchActions } from './search.actions';
import { MIN_QUERY_LENGTH } from './search.constants';

export const SEARCH_FEATURE_KEY = 'search';

export const resultsAdapter = createEntityAdapter<BookVm>({
  selectId: (book) => book.key,
});

export interface SearchState extends EntityState<BookVm> {
  query: string;

  activeQuery: string;

  cursor: string | null;

  loading: boolean;

  loadingMore: boolean;

  error: string | null;

  pageError: string | null;
}

export const initialState: SearchState = resultsAdapter.getInitialState({
  query: '',
  activeQuery: '',
  cursor: null,
  loading: false,
  loadingMore: false,
  error: null,
  pageError: null,
});

export const searchFeature = createFeature({
  name: SEARCH_FEATURE_KEY,
  reducer: createReducer(
    initialState,
    on(SearchActions.queryChanged, (state, { query }) => {
      const normalized = normalizeQuery(query);
      if (normalized === state.activeQuery) {
        return {
          ...state,
          query,
          loading: false,
          error: null,
          pageError: null,
        };
      }

      return {
        ...state,
        query,
        error: null,
        pageError: null,
        loading: normalized.length >= MIN_QUERY_LENGTH,
      };
    }),
    on(SearchActions.suggestionPicked, (state, { query }) => ({
      ...state,
      query,
      error: null,
      pageError: null,
      loading: normalizeQuery(query).length >= MIN_QUERY_LENGTH,
    })),
    on(SearchActions.searchSucceeded, (state, { query, books, nextCursor }) =>
      resultsAdapter.setAll(books, {
        ...state,
        activeQuery: query,
        cursor: nextCursor,
        loading: false,
        loadingMore: false,
        error: null,
        pageError: null,
      }),
    ),
    on(SearchActions.searchFailed, (state, { error }) => ({
      ...state,
      loading: false,
      error,
    })),
    on(SearchActions.searchSkipped, (state) => ({ ...state, loading: false })),
    on(SearchActions.nextPageRequested, (state) =>
      state.cursor === null || state.loading || state.loadingMore
        ? state
        : { ...state, loadingMore: true, pageError: null },
    ),
    on(SearchActions.pageSucceeded, (state, { query, books, nextCursor }) =>
      query !== state.activeQuery
        ? { ...state, loadingMore: false }
        : resultsAdapter.addMany(books, {
            ...state,
            pageError: null,
            cursor: nextCursor === state.cursor ? null : nextCursor,
            loadingMore: false,
          }),
    ),
    on(SearchActions.pageFailed, (state, { error }) => ({
      ...state,
      loadingMore: false,
      pageError: error,
    })),
    on(SearchActions.resultsCleared, (state) =>
      resultsAdapter.removeAll({ ...initialState, query: state.query }),
    ),
  ),
});
