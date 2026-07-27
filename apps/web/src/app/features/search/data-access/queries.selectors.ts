import { queriesAdapter, queriesFeature } from './queries.reducer';

export const { selectQueriesState } = queriesFeature;

export const { selectAll: selectAllQueries } =
  queriesAdapter.getSelectors(selectQueriesState);
