import { QueriesActions } from './queries.actions';
import {
  initialState,
  queriesAdapter,
  queriesFeature,
} from './queries.reducer';

const reducer = queriesFeature.reducer;
const { selectAll } = queriesAdapter.getSelectors();

describe('queries reducer', () => {
  it('adds a new query with useCount 1', () => {
    const next = reducer(
      initialState,
      QueriesActions.queryRecorded({
        query: 'dune',
        tokens: ['dune'],
        resultCount: 42,
        exact: true,
        at: 100,
      }),
    );
    expect(selectAll(next)).toEqual([
      {
        query: 'dune',
        tokens: ['dune'],
        resultCount: 42,
        exact: true,
        useCount: 1,
        lastUsedAt: 100,
      },
    ]);
  });

  it('bumps useCount and recency when the same query is recorded again', () => {
    const first = reducer(
      initialState,
      QueriesActions.queryRecorded({
        query: 'dune',
        tokens: ['dune'],
        resultCount: 42,
        exact: true,
        at: 100,
      }),
    );
    const second = reducer(
      first,
      QueriesActions.queryRecorded({
        query: 'dune',
        tokens: ['dune'],
        resultCount: 50,
        exact: true,
        at: 200,
      }),
    );
    expect(selectAll(second)).toEqual([
      {
        query: 'dune',
        tokens: ['dune'],
        resultCount: 50,
        exact: true,
        useCount: 2,
        lastUsedAt: 200,
      },
    ]);
  });

  it('sorts most-recently-used first', () => {
    let state = reducer(
      initialState,
      QueriesActions.queryRecorded({
        query: 'a',
        tokens: ['a'],
        resultCount: 1,
        exact: true,
        at: 100,
      }),
    );
    state = reducer(
      state,
      QueriesActions.queryRecorded({
        query: 'b',
        tokens: ['b'],
        resultCount: 1,
        exact: true,
        at: 200,
      }),
    );
    expect(selectAll(state).map((q) => q.query)).toEqual(['b', 'a']);
  });
});
