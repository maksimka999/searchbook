import { createSelector } from '@ngrx/store';
import { normalizeQuery } from './query-record';
import { MIN_QUERY_LENGTH } from './search.constants';
import { resultsAdapter, searchFeature } from './search.reducer';

export const {
  selectSearchState,
  selectQuery,
  selectCursor,
  selectLoading,
  selectLoadingMore,
  selectError,
  selectPageError,
} = searchFeature;

const resultsSelectors = resultsAdapter.getSelectors(selectSearchState);

export const selectResults = resultsSelectors.selectAll;

export const selectLoadedCount = resultsSelectors.selectTotal;

export const selectHasMore = createSelector(
  selectCursor,
  (cursor) => cursor !== null,
);

export const selectIsEmpty = createSelector(
  selectSearchState,
  selectLoadedCount,
  (state, count) =>
    !state.loading &&
    normalizeQuery(state.query).length >= MIN_QUERY_LENGTH &&
    count === 0 &&
    state.error === null,
);
