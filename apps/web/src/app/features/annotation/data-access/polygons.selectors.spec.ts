import { Polygon } from '../domain/polygon';
import { PolygonsActions } from './polygons.actions';
import {
  initialState,
  MAX_ANNOTATED_IMAGES,
  polygonsFeature,
  PolygonsState,
} from './polygons.reducer';
import { selectPolygonsByImage } from './polygons.selectors';

const reducer = polygonsFeature.reducer;

function poly(id: string, imageId: string): Polygon {
  return { id, imageId, points: [{ x: 0, y: 0 }], rotation: 0, fill: '#fff' };
}

describe('polygons slice', () => {
  it('filters polygons by image via the selector factory', () => {
    let state = reducer(
      initialState,
      PolygonsActions.polygonAdded({ polygon: poly('p1', 'bookA') }),
    );
    state = reducer(
      state,
      PolygonsActions.polygonAdded({ polygon: poly('p2', 'bookB') }),
    );
    state = reducer(
      state,
      PolygonsActions.polygonAdded({ polygon: poly('p3', 'bookA') }),
    );

    const root = { [polygonsFeature.name]: state };
    expect(selectPolygonsByImage('bookA')(root).map((p) => p.id)).toEqual([
      'p1',
      'p3',
    ]);
    expect(selectPolygonsByImage('bookB')(root).map((p) => p.id)).toEqual([
      'p2',
    ]);
  });

  it('moves, rotates and deletes by id', () => {
    let state = reducer(
      initialState,
      PolygonsActions.polygonAdded({ polygon: poly('p1', 'bookA') }),
    );
    state = reducer(
      state,
      PolygonsActions.polygonMoved({ id: 'p1', points: [{ x: 0.5, y: 0.5 }] }),
    );
    state = reducer(
      state,
      PolygonsActions.polygonRotated({ id: 'p1', rotation: 1.5 }),
    );
    expect(state.entities['p1']).toMatchObject({
      points: [{ x: 0.5, y: 0.5 }],
      rotation: 1.5,
    });

    state = reducer(state, PolygonsActions.polygonDeleted({ id: 'p1' }));
    expect(state.ids).toEqual([]);
  });
});

describe('polygons retention', () => {
  const add = (state: PolygonsState, id: string, imageId: string) =>
    reducer(
      state,
      PolygonsActions.polygonAdded({ polygon: poly(id, imageId) }),
    );

  function annotateMany(count: number): PolygonsState {
    let state = initialState;
    for (let i = 0; i < count; i++) state = add(state, `p${i}`, `book${i}`);
    return state;
  }

  it('remembers images up to the cap', () => {
    const state = annotateMany(MAX_ANNOTATED_IMAGES);

    expect(state.images).toHaveLength(MAX_ANNOTATED_IMAGES);
    expect(state.ids).toHaveLength(MAX_ANNOTATED_IMAGES);
  });

  it('evicts the least recently annotated image past the cap', () => {
    const state = add(
      annotateMany(MAX_ANNOTATED_IMAGES),
      'newest',
      'bookNewest',
    );

    expect(state.images).toHaveLength(MAX_ANNOTATED_IMAGES);
    expect(state.images).not.toContain('book0');
    expect(state.images[state.images.length - 1]).toBe('bookNewest');

    expect(state.entities['p0']).toBeUndefined();
    expect(state.entities['newest']).toBeDefined();
  });

  it('evicts whole drawings, never part of one', () => {
    let state = initialState;
    state = add(state, 'a1', 'bookOld');
    state = add(state, 'a2', 'bookOld');
    for (let i = 0; i < MAX_ANNOTATED_IMAGES; i++) {
      state = add(state, `p${i}`, `book${i}`);
    }

    expect(state.entities['a1']).toBeUndefined();
    expect(state.entities['a2']).toBeUndefined();
  });

  it('spares a drawing that is still being edited', () => {
    let state = add(initialState, 'old', 'bookOld');
    for (let i = 0; i < MAX_ANNOTATED_IMAGES - 1; i++) {
      state = add(state, `p${i}`, `book${i}`);
    }

    state = reducer(
      state,
      PolygonsActions.polygonMoved({ id: 'old', points: [{ x: 0.2, y: 0.2 }] }),
    );
    state = add(state, 'overflow', 'bookOverflow');

    expect(state.entities['old']).toBeDefined();
    expect(state.images).not.toContain('book0');
  });

  it('forgets an image once its last polygon is deleted', () => {
    let state = add(initialState, 'p1', 'bookA');
    state = add(state, 'p2', 'bookA');

    state = reducer(state, PolygonsActions.polygonDeleted({ id: 'p1' }));
    expect(state.images).toEqual(['bookA']);

    state = reducer(state, PolygonsActions.polygonDeleted({ id: 'p2' }));
    expect(state.images).toEqual([]);
  });

  it('does not churn state when the newest image is touched again', () => {
    const state = add(initialState, 'p1', 'bookA');

    const next = reducer(
      state,
      PolygonsActions.polygonRotated({ id: 'p1', rotation: 0.5 }),
    );

    expect(next.images).toBe(state.images);
  });
});
