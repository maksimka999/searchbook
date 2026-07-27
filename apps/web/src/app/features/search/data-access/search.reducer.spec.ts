import { BookVm } from '../../../core/api/book.models';
import { SearchActions } from './search.actions';
import {
  initialState,
  resultsAdapter,
  searchFeature,
  SearchState,
} from './search.reducer';

const reducer = searchFeature.reducer;
const { selectAll } = resultsAdapter.getSelectors();
const keys = (state: SearchState): string[] =>
  selectAll(state).map((b) => b.key);

function book(key: string): BookVm {
  return { key, title: key, authors: [], year: null, coverUrl: null };
}

describe('search reducer', () => {
  it('flags loading for a meaningful query', () => {
    const next = reducer(
      initialState,
      SearchActions.queryChanged({ query: 'dune' }),
    );
    expect(next.query).toBe('dune');
    expect(next.loading).toBe(true);
  });

  it('does not flag loading for a too-short query', () => {
    const next = reducer(
      initialState,
      SearchActions.queryChanged({ query: 'd' }),
    );
    expect(next.loading).toBe(false);
  });

  it('replaces results and takes the cursor from the response', () => {
    const next = reducer(
      { ...initialState, loading: true },
      SearchActions.searchSucceeded({
        query: 'dune',
        books: [book('a'), book('b')],
        nextCursor: 'cursor-2',
      }),
    );
    expect(keys(next)).toEqual(['a', 'b']);
    expect(next.activeQuery).toBe('dune');
    expect(next.cursor).toBe('cursor-2');
    expect(next.loading).toBe(false);
  });

  it('appends a page in arrival order and advances the cursor', () => {
    const loaded: SearchState = resultsAdapter.setAll([book('a')], {
      ...initialState,
      activeQuery: 'dune',
      cursor: 'cursor-2',
      loadingMore: true,
    });

    const next = reducer(
      loaded,
      SearchActions.pageSucceeded({
        query: 'dune',
        books: [book('b'), book('c')],
        nextCursor: 'cursor-3',
      }),
    );

    expect(keys(next)).toEqual(['a', 'b', 'c']);
    expect(next.cursor).toBe('cursor-3');
    expect(next.loadingMore).toBe(false);
  });

  it('dedups a key already present when appending a page', () => {
    const loaded: SearchState = resultsAdapter.setAll([book('a')], {
      ...initialState,
      activeQuery: 'dune',
      cursor: 'cursor-2',
    });

    const next = reducer(
      loaded,
      SearchActions.pageSucceeded({
        query: 'dune',
        books: [book('a'), book('b')],
        nextCursor: 'cursor-3',
      }),
    );

    expect(keys(next)).toEqual(['a', 'b']);
  });

  it('drops a page that belongs to a query the user has already moved on from', () => {
    const loaded: SearchState = resultsAdapter.setAll([book('new-1')], {
      ...initialState,
      activeQuery: 'dune',
      cursor: 'dune-cursor-2',
      loadingMore: true,
    });

    const next = reducer(
      loaded,
      SearchActions.pageSucceeded({
        query: 'tolkien',
        books: [book('stale-1'), book('stale-2')],
        nextCursor: 'tolkien-cursor-3',
      }),
    );

    expect(keys(next)).toEqual(['new-1']);

    expect(next.cursor).toBe('dune-cursor-2');
    expect(next.loadingMore).toBe(false);
  });

  describe('failures', () => {
    const loaded = (): SearchState =>
      resultsAdapter.setAll([book('a'), book('b')], {
        ...initialState,
        query: 'dune',
        activeQuery: 'dune',
        cursor: 'cursor-2',
        loadingMore: true,
      });

    it('keeps every loaded row when a page fails', () => {
      const next = reducer(
        loaded(),
        SearchActions.pageFailed({ error: 'Request failed (429)' }),
      );

      expect(keys(next)).toEqual(['a', 'b']);
      expect(next.pageError).toBe('Request failed (429)');
      expect(next.loadingMore).toBe(false);

      expect(next.error).toBeNull();
    });

    it('keeps the cursor after a page failure, so the retry can resume', () => {
      const next = reducer(
        loaded(),
        SearchActions.pageFailed({ error: 'boom' }),
      );

      expect(next.cursor).toBe('cursor-2');
    });

    it('clears the page error as the retry starts', () => {
      const failed: SearchState = {
        ...loaded(),
        loadingMore: false,
        pageError: 'boom',
      };

      const next = reducer(failed, SearchActions.nextPageRequested());

      expect(next.pageError).toBeNull();
      expect(next.loadingMore).toBe(true);
    });

    it('clears the page error when a later page succeeds', () => {
      const failed: SearchState = {
        ...loaded(),
        loadingMore: false,
        pageError: 'boom',
      };

      const next = reducer(
        failed,
        SearchActions.pageSucceeded({
          query: 'dune',
          books: [book('c')],
          nextCursor: 'cursor-3',
        }),
      );

      expect(next.pageError).toBeNull();
      expect(keys(next)).toEqual(['a', 'b', 'c']);
    });

    it('reports a failed search on the screen-level error instead', () => {
      const next = reducer(
        { ...initialState, loading: true },
        SearchActions.searchFailed({ error: 'Network error' }),
      );

      expect(next.error).toBe('Network error');
      expect(next.loading).toBe(false);
    });

    it.each([
      ['a new keystroke', SearchActions.queryChanged({ query: 'tolkien' })],
      ['a picked suggestion', SearchActions.suggestionPicked({ query: 'x' })],
    ])('drops both errors on %s', (_case, action) => {
      const failed: SearchState = {
        ...loaded(),
        error: 'search boom',
        pageError: 'page boom',
      };

      const next = reducer(failed, action);

      expect(next.error).toBeNull();
      expect(next.pageError).toBeNull();
    });
  });

  describe('nextPageRequested gate', () => {
    it('sets loadingMore only when a page can actually be fetched', () => {
      const ready: SearchState = { ...initialState, cursor: 'cursor-2' };
      expect(
        reducer(ready, SearchActions.nextPageRequested()).loadingMore,
      ).toBe(true);
    });

    it('is a no-op when the list is exhausted', () => {
      const done: SearchState = { ...initialState, cursor: null };
      expect(reducer(done, SearchActions.nextPageRequested())).toBe(done);
    });

    it('is a no-op while a page is already loading (dedup guard)', () => {
      const busy: SearchState = {
        ...initialState,
        cursor: 'cursor-2',
        loadingMore: true,
      };
      expect(reducer(busy, SearchActions.nextPageRequested())).toBe(busy);
    });
  });

  it('clears results but keeps the current query text', () => {
    const loaded: SearchState = resultsAdapter.setAll([book('a')], {
      ...initialState,
      query: 'ab',
      activeQuery: 'ab',
      cursor: 'cursor-2',
    });

    const next = reducer(loaded, SearchActions.resultsCleared());

    expect(keys(next)).toEqual([]);
    expect(next.query).toBe('ab');
    expect(next.activeQuery).toBe('');
    expect(next.cursor).toBeNull();
  });

  describe('an edit that normalizes to the loaded query', () => {
    const loaded = (): SearchState =>
      resultsAdapter.setAll([book('a'), book('b')], {
        ...initialState,
        query: 'tolkien',
        activeQuery: 'tolkien',
        cursor: 'cursor-4',
      });

    it.each(['tolkien ', ' tolkien', 'Tolkien', 'TOLKIEN'])(
      'does not flag loading for %p — no request will be made',
      (typed) => {
        const next = reducer(
          loaded(),
          SearchActions.queryChanged({ query: typed }),
        );
        expect(next.loading).toBe(false);
        expect(next.query).toBe(typed);
      },
    );

    it('keeps the cursor, so the rest of the list is still reachable', () => {
      const next = reducer(
        loaded(),
        SearchActions.queryChanged({ query: 'tolkien ' }),
      );
      expect(next.cursor).toBe('cursor-4');
      expect(keys(next)).toEqual(['a', 'b']);
    });

    it('still flags loading when a suggestion is picked — that is an explicit re-run', () => {
      const next = reducer(
        loaded(),
        SearchActions.suggestionPicked({ query: 'tolkien' }),
      );
      expect(next.loading).toBe(true);
    });

    it('lowers loading that a since-undone keystroke raised', () => {
      const typo = reducer(
        loaded(),
        SearchActions.queryChanged({ query: 'tolkienx' }),
      );
      expect(typo.loading).toBe(true);

      const undone = reducer(
        typo,
        SearchActions.queryChanged({ query: 'tolkien' }),
      );
      expect(undone.loading).toBe(false);

      expect(keys(undone)).toEqual(['a', 'b']);
      expect(undone.cursor).toBe('cursor-4');
    });

    it('clears a previous query’s failure once the input matches the loaded results again', () => {
      const failed = reducer(
        reducer(loaded(), SearchActions.queryChanged({ query: 'tolkienx' })),
        SearchActions.searchFailed({ error: 'Network error' }),
      );
      expect(failed.error).toBe('Network error');

      const next = reducer(
        failed,
        SearchActions.queryChanged({ query: 'tolkien' }),
      );

      expect(next.error).toBeNull();
    });
  });

  describe('searchSkipped', () => {
    it('lowers loading and leaves everything else alone', () => {
      const loading = resultsAdapter.setAll([book('a'), book('b')], {
        ...initialState,
        query: 'tolkien',
        activeQuery: 'tolkien',
        cursor: 'cursor-4',
        loading: true,
      });

      const next = reducer(loading, SearchActions.searchSkipped());

      expect(next.loading).toBe(false);
      expect(next.activeQuery).toBe('tolkien');
      expect(next.cursor).toBe('cursor-4');
      expect(keys(next)).toEqual(['a', 'b']);
    });
  });

  describe('end of the list', () => {
    it('ends when the first page returns no cursor', () => {
      const next = reducer(
        initialState,
        SearchActions.searchSucceeded({
          query: 'dune',
          books: [book('a')],
          nextCursor: null,
        }),
      );
      expect(next.cursor).toBeNull();
    });

    it('ends when a page returns no cursor', () => {
      const loaded: SearchState = resultsAdapter.setAll([book('a')], {
        ...initialState,
        activeQuery: 'dune',
        cursor: 'cursor-2',
      });

      const next = reducer(
        loaded,
        SearchActions.pageSucceeded({
          query: 'dune',
          books: [book('b')],
          nextCursor: null,
        }),
      );

      expect(next.cursor).toBeNull();
    });

    it('stops rather than loop when the server hands back the same cursor', () => {
      const loaded: SearchState = resultsAdapter.setAll([book('a')], {
        ...initialState,
        activeQuery: 'dune',
        cursor: 'cursor-2',
      });

      const next = reducer(
        loaded,
        SearchActions.pageSucceeded({
          query: 'dune',
          books: [book('b')],
          nextCursor: 'cursor-2',
        }),
      );

      expect(keys(next)).toEqual(['a', 'b']);
      expect(next.cursor).toBeNull();
    });
  });
});
