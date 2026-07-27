import { createEntityAdapter, EntityState } from '@ngrx/entity';
import { createFeature, createReducer, on } from '@ngrx/store';
import { QueriesActions } from './queries.actions';
import { QueryRecord } from './query-record';
import { MAX_REMEMBERED_QUERIES } from './search.constants';

export const QUERIES_FEATURE_KEY = 'queries';

export const queriesAdapter = createEntityAdapter<QueryRecord>({
  selectId: (record) => record.query,
  sortComparer: (a, b) => b.lastUsedAt - a.lastUsedAt,
});

export type QueriesState = EntityState<QueryRecord>;

export const initialState: QueriesState = queriesAdapter.getInitialState();

export const queriesFeature = createFeature({
  name: QUERIES_FEATURE_KEY,
  reducer: createReducer(
    initialState,
    on(
      QueriesActions.queryRecorded,
      (state, { query, tokens, resultCount, exact, at }) => {
        const existing = state.entities[query];
        const next = queriesAdapter.upsertOne(
          {
            query,
            tokens,
            resultCount,
            exact,
            useCount: (existing?.useCount ?? 0) + 1,
            lastUsedAt: at,
          },
          state,
        );

        if (next.ids.length <= MAX_REMEMBERED_QUERIES) return next;
        return queriesAdapter.removeMany(
          [...next.ids].slice(MAX_REMEMBERED_QUERIES) as string[],
          next,
        );
      },
    ),
  ),
});
