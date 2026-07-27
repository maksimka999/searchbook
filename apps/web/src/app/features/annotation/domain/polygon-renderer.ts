import { centroid, displayPoints, type Rect, type Vec2 } from './geometry';

export const HANDLE_DIST_PX = 44;

export const HIT_RADIUS_PX = 12;

export const MIN_VERTICES = 3;

const ACCENT = '#2f6feb';
const CLOSABLE = '#3ddc84';
const WHITE = '#ffffff';

const FILL_ALPHA = 0.28;

export function rotationHandleAt(
  points: readonly Vec2[],
  rotation: number,
  rect: Rect,
): Vec2 {
  const c = centroid(displayPoints(points, 0, rect));
  return {
    x: c.x + HANDLE_DIST_PX * Math.cos(rotation - Math.PI / 2),
    y: c.y + HANDLE_DIST_PX * Math.sin(rotation - Math.PI / 2),
  };
}

export class PolygonRenderer {
  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  clear(rect: Rect): void {
    this.ctx.clearRect(0, 0, rect.width, rect.height);
  }

  polygon(
    points: readonly Vec2[],
    rotation: number,
    rect: Rect,
    fill: string,
    selected: boolean,
  ): void {
    const pts = displayPoints(points, rotation, rect);
    if (pts.length === 0) return;

    this.trace(pts, true);

    this.ctx.globalAlpha = FILL_ALPHA;
    this.ctx.fillStyle = fill;
    this.ctx.fill();
    this.ctx.globalAlpha = 1;
    this.ctx.strokeStyle = fill;
    this.ctx.lineWidth = selected ? 3 : 2;
    this.ctx.stroke();
  }

  handles(points: readonly Vec2[], rotation: number, rect: Rect): void {
    for (const p of displayPoints(points, rotation, rect)) {
      this.dot(p, 4, WHITE, ACCENT);
    }

    const pivot = centroid(displayPoints(points, 0, rect));
    const handle = rotationHandleAt(points, rotation, rect);

    this.ctx.strokeStyle = ACCENT;
    this.ctx.lineWidth = 1.5;
    this.ctx.beginPath();
    this.ctx.moveTo(pivot.x, pivot.y);
    this.ctx.lineTo(handle.x, handle.y);
    this.ctx.stroke();

    this.dot(handle, 6, ACCENT, WHITE);
  }

  draft(points: readonly Vec2[], hover: Vec2 | null, rect: Rect): void {
    if (points.length === 0) return;
    const pts = points.map((p) => displayPoints([p], 0, rect)[0]);

    this.ctx.strokeStyle = ACCENT;
    this.ctx.lineWidth = 2;
    this.trace(hover ? [...pts, hover] : pts, false);
    this.ctx.stroke();

    for (const p of pts) this.dot(p, 4, ACCENT, WHITE);
    this.dot(
      pts[0],
      HIT_RADIUS_PX / 2,
      points.length >= MIN_VERTICES ? CLOSABLE : ACCENT,
      WHITE,
    );
  }

  private trace(pts: readonly Vec2[], close: boolean): void {
    this.ctx.beginPath();
    this.ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) this.ctx.lineTo(pts[i].x, pts[i].y);
    if (close) this.ctx.closePath();
  }

  private dot(p: Vec2, radius: number, fill: string, stroke: string): void {
    this.ctx.beginPath();
    this.ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    this.ctx.fillStyle = fill;
    this.ctx.fill();
    this.ctx.strokeStyle = stroke;
    this.ctx.lineWidth = 1;
    this.ctx.stroke();
  }
}
