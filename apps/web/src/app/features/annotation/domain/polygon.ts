import { Vec2 } from './geometry';

export interface Polygon {
  id: string;

  imageId: string;
  points: Vec2[];
  rotation: number;

  fill: string;
}
