import { createSelector } from '@ngrx/store';
import { polygonsAdapter, polygonsFeature } from './polygons.reducer';

export const { selectPolygonsState } = polygonsFeature;

export const { selectAll: selectAllPolygons } =
  polygonsAdapter.getSelectors(selectPolygonsState);

export const selectPolygonsByImage = (imageId: string) =>
  createSelector(selectAllPolygons, (polygons) =>
    polygons.filter((p) => p.imageId === imageId),
  );
