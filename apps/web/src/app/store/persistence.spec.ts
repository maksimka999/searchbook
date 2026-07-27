import { ActionReducer, INIT } from '@ngrx/store';
import { POLYGONS_FEATURE_KEY } from '../features/annotation/data-access/polygons.reducer';
import { QUERIES_FEATURE_KEY } from '../features/search/data-access/queries.reducer';
import { hydrationMetaReducer, persistenceMetaReducer } from './persistence';

const STORAGE_KEY = 'task-store-v3';

interface State {
  [QUERIES_FEATURE_KEY]: unknown;
  [POLYGONS_FEATURE_KEY]: unknown;
  search: unknown;
}

const empty = { ids: [], entities: {} };

function baseState(overrides: Partial<State> = {}): State {
  return {
    [QUERIES_FEATURE_KEY]: empty,
    [POLYGONS_FEATURE_KEY]: empty,
    search: { results: [] },
    ...overrides,
  };
}

const identity: ActionReducer<State> = (state) => state ?? baseState();

describe('store persistence', () => {
  beforeEach(() => localStorage.clear());

  describe('hydration', () => {
    it('restores persisted slices on INIT', () => {
      const queries = { ids: ['dune'], entities: { dune: { query: 'dune' } } };
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ [QUERIES_FEATURE_KEY]: queries }),
      );

      const next = hydrationMetaReducer(identity)(baseState(), { type: INIT });

      expect(next[QUERIES_FEATURE_KEY]).toEqual(queries);
    });

    it('leaves transient slices alone', () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          [QUERIES_FEATURE_KEY]: empty,
          search: { results: ['stale'] },
        }),
      );

      const next = hydrationMetaReducer(identity)(baseState(), { type: INIT });

      expect(next.search).toEqual({ results: [] });
    });

    it('survives a corrupt payload rather than failing to boot', () => {
      localStorage.setItem(STORAGE_KEY, '{not json');

      const next = hydrationMetaReducer(identity)(baseState(), { type: INIT });

      expect(next).toEqual(baseState());
    });

    it.each([
      ['not an object', 'nonsense'],
      ['missing entities', { ids: ['a'] }],
      ['missing ids', { entities: { a: {} } }],
      ['non-string ids', { ids: [1, 2], entities: { 1: {}, 2: {} } }],
      [
        'an id with no entity behind it',
        { ids: ['a', 'ghost'], entities: { a: {} } },
      ],
    ])('ignores a slice that is %s', (_label, malformed) => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ [QUERIES_FEATURE_KEY]: malformed }),
      );

      const next = hydrationMetaReducer(identity)(baseState(), { type: INIT });

      expect(next[QUERIES_FEATURE_KEY]).toEqual(empty);
    });

    describe('the polygon slice', () => {
      const drawn = {
        ids: ['p1'],
        entities: { p1: { id: 'p1', imageId: '/works/OL1W' } },
      };

      it('restores a slice that carries its LRU list', () => {
        const slice = { ...drawn, images: ['/works/OL1W'] };
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ [POLYGONS_FEATURE_KEY]: slice }),
        );

        const next = hydrationMetaReducer(identity)(baseState(), {
          type: INIT,
        });

        expect(next[POLYGONS_FEATURE_KEY]).toEqual(slice);
      });

      it.each([
        ['no images list at all', drawn],
        ['a non-array images field', { ...drawn, images: '/works/OL1W' }],
        ['non-string entries in it', { ...drawn, images: [1, 2] }],
      ])('ignores a slice with %s', (_label, malformed) => {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ [POLYGONS_FEATURE_KEY]: malformed }),
        );

        const next = hydrationMetaReducer(identity)(baseState(), {
          type: INIT,
        });

        expect(next[POLYGONS_FEATURE_KEY]).toEqual(empty);
      });

      it('does not impose the LRU list on the query slice', () => {
        const queries = {
          ids: ['dune'],
          entities: { dune: { query: 'dune' } },
        };
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ [QUERIES_FEATURE_KEY]: queries }),
        );

        const next = hydrationMetaReducer(identity)(baseState(), {
          type: INIT,
        });

        expect(next[QUERIES_FEATURE_KEY]).toEqual(queries);
      });
    });

    it('does not hydrate on ordinary actions', () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          [QUERIES_FEATURE_KEY]: { ids: ['dune'], entities: { dune: {} } },
        }),
      );

      const next = hydrationMetaReducer(identity)(baseState(), {
        type: '[Search] Query Changed',
      });

      expect(next[QUERIES_FEATURE_KEY]).toEqual(empty);
    });
  });

  describe('persistence', () => {
    const changing = (key: keyof State): ActionReducer<State> => {
      return (state) => ({
        ...(state as State),
        [key]: { ids: ['x'], entities: { x: {} } },
      });
    };

    it('writes only the persisted slices when one of them changes', () => {
      persistenceMetaReducer(changing(QUERIES_FEATURE_KEY))(baseState(), {
        type: 'any',
      });

      const written = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      expect(Object.keys(written).sort()).toEqual(
        [POLYGONS_FEATURE_KEY, QUERIES_FEATURE_KEY].sort(),
      );
    });

    it('does not touch storage when no persisted slice changed', () => {
      persistenceMetaReducer(changing('search'))(baseState(), { type: 'any' });

      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it('does not write on the very first reduction, before state exists', () => {
      persistenceMetaReducer(identity)(undefined, { type: INIT });

      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });
  });
});
