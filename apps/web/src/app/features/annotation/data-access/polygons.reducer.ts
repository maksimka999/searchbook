import { createEntityAdapter, EntityState } from '@ngrx/entity';
import { createFeature, createReducer, on } from '@ngrx/store';
import { Polygon } from '../domain/polygon';
import { PolygonsActions } from './polygons.actions';

export const POLYGONS_FEATURE_KEY = 'polygons';

export const MAX_ANNOTATED_IMAGES = 50;

export const polygonsAdapter = createEntityAdapter<Polygon>({
  selectId: (polygon) => polygon.id,
});

export interface PolygonsState extends EntityState<Polygon> {
  images: string[];
}

export const initialState: PolygonsState = polygonsAdapter.getInitialState({
  images: [],
});

export const polygonsFeature = createFeature({
  name: POLYGONS_FEATURE_KEY,
  reducer: createReducer(
    initialState,
    on(PolygonsActions.polygonAdded, (state, { polygon }) =>
      evictOldest(
        polygonsAdapter.addOne(polygon, touch(state, polygon.imageId)),
      ),
    ),
    on(PolygonsActions.polygonMoved, (state, { id, points }) =>
      polygonsAdapter.updateOne(
        { id, changes: { points } },
        touch(state, imageOf(state, id)),
      ),
    ),
    on(PolygonsActions.polygonRotated, (state, { id, rotation }) =>
      polygonsAdapter.updateOne(
        { id, changes: { rotation } },
        touch(state, imageOf(state, id)),
      ),
    ),
    on(PolygonsActions.polygonDeleted, (state, { id }) =>
      forgetEmptyImages(polygonsAdapter.removeOne(id, state)),
    ),
  ),
});

function imageOf(state: PolygonsState, id: string): string | undefined {
  return state.entities[id]?.imageId;
}

function touch(state: PolygonsState, imageId?: string): PolygonsState {
  if (imageId === undefined) return state;

  if (state.images[state.images.length - 1] === imageId) return state;

  return {
    ...state,
    images: [...state.images.filter((id) => id !== imageId), imageId],
  };
}

function evictOldest(state: PolygonsState): PolygonsState {
  if (state.images.length <= MAX_ANNOTATED_IMAGES) return state;

  const evicted = new Set(
    state.images.slice(0, state.images.length - MAX_ANNOTATED_IMAGES),
  );
  const orphans = Object.values(state.entities)
    .filter(
      (polygon): polygon is Polygon =>
        !!polygon && evicted.has(polygon.imageId),
    )
    .map((polygon) => polygon.id);

  return polygonsAdapter.removeMany(orphans, {
    ...state,
    images: state.images.filter((id) => !evicted.has(id)),
  });
}

function forgetEmptyImages(state: PolygonsState): PolygonsState {
  const alive = new Set(
    Object.values(state.entities).map((polygon) => polygon?.imageId),
  );
  const images = state.images.filter((id) => alive.has(id));

  return images.length === state.images.length ? state : { ...state, images };
}
