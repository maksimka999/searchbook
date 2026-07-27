export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function centroid(points: readonly Vec2[]): Vec2 {
  if (points.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / points.length, y: sy / points.length };
}

export function rotate(p: Vec2, center: Vec2, angle: number): Vec2 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

export function toPixel(p: Vec2, rect: Rect): Vec2 {
  return { x: rect.x + p.x * rect.width, y: rect.y + p.y * rect.height };
}

export function toNormalized(p: Vec2, rect: Rect): Vec2 {
  return { x: (p.x - rect.x) / rect.width, y: (p.y - rect.y) / rect.height };
}

export function translate(points: readonly Vec2[], delta: Vec2): Vec2[] {
  return points.map((p) => ({ x: p.x + delta.x, y: p.y + delta.y }));
}

export function clampDelta(points: readonly Vec2[], delta: Vec2): Vec2 {
  if (points.length === 0) return delta;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);

  return {
    x: clampAxis(delta.x, Math.min(...xs), Math.max(...xs)),
    y: clampAxis(delta.y, Math.min(...ys), Math.max(...ys)),
  };
}

function clampAxis(delta: number, min: number, max: number): number {
  return Math.max(-min, Math.min(delta, 1 - max));
}

export function normalizedPose(
  points: readonly Vec2[],
  rotation: number,
  rect: Rect,
): Vec2[] {
  if (rotation === 0) return [...points];
  return displayPoints(points, rotation, rect).map((p) =>
    toNormalized(p, rect),
  );
}

export function displayPoints(
  points: readonly Vec2[],
  rotation: number,
  rect: Rect,
): Vec2[] {
  const pixels = points.map((p) => toPixel(p, rect));
  if (rotation === 0) return pixels;
  const c = centroid(pixels);
  return pixels.map((p) => rotate(p, c, rotation));
}

export function angleOf(center: Vec2, p: Vec2): number {
  return Math.atan2(p.y - center.y, p.x - center.x);
}

export function hitTest(
  point: Vec2,
  points: readonly Vec2[],
  rotation: number,
  rect: Rect,
): boolean {
  return pointInPolygon(point, displayPoints(points, rotation, rect));
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function pointInPolygon(point: Vec2, polygon: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    const straddlesY = a.y > point.y !== b.y > point.y;
    if (straddlesY) {
      const xCross = ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
      if (point.x < xCross) inside = !inside;
    }
  }
  return inside;
}
