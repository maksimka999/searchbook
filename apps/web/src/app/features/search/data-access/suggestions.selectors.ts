import { createSelector } from '@ngrx/store';
import { selectAllQueries } from './queries.selectors';
import { rankSuggestions } from './rank-suggestions';
import { selectQuery } from './search.selectors';

export const selectSuggestions = createSelector(
  selectAllQueries,
  selectQuery,
  rankSuggestions,
);
