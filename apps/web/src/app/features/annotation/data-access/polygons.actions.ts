import { createActionGroup, props } from '@ngrx/store';
import { Vec2 } from '../domain/geometry';
import { Polygon } from '../domain/polygon';

export const PolygonsActions = createActionGroup({
  source: 'Polygons',
  events: {
    'Polygon Added': props<{ polygon: Polygon }>(),
    'Polygon Moved': props<{ id: string; points: Vec2[] }>(),
    'Polygon Rotated': props<{ id: string; rotation: number }>(),
    'Polygon Deleted': props<{ id: string }>(),
  },
});
