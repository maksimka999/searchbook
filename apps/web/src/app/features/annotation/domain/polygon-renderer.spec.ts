import { Rect, Vec2 } from './geometry';
import {
  HANDLE_DIST_PX,
  MIN_VERTICES,
  PolygonRenderer,
  rotationHandleAt,
} from './polygon-renderer';

const RECT: Rect = { x: 0, y: 0, width: 200, height: 100 };

const SQUARE: Vec2[] = [
  { x: 0.25, y: 0.25 },
  { x: 0.75, y: 0.25 },
  { x: 0.75, y: 0.75 },
  { x: 0.25, y: 0.75 },
];

function fakeContext() {
  const calls: { op: string; args: unknown[] }[] = [];
  const record =
    (op: string) =>
    (...args: unknown[]) =>
      void calls.push({ op, args });

  const ctx = {
    beginPath: record('beginPath'),
    closePath: record('closePath'),
    moveTo: record('moveTo'),
    lineTo: record('lineTo'),
    arc: record('arc'),
    fill: record('fill'),
    stroke: record('stroke'),
    clearRect: record('clearRect'),
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
  } as unknown as CanvasRenderingContext2D;

  const ops = (name: string) => calls.filter((call) => call.op === name);
  return { ctx, calls, ops };
}

describe('rotationHandleAt', () => {
  it('sits directly above the centroid at zero rotation', () => {
    const handle = rotationHandleAt(SQUARE, 0, RECT);

    expect(handle.x).toBeCloseTo(100);
    expect(handle.y).toBeCloseTo(50 - HANDLE_DIST_PX);
  });

  it('orbits the centroid as the polygon rotates', () => {
    const handle = rotationHandleAt(SQUARE, Math.PI / 2, RECT);

    expect(handle.x).toBeCloseTo(100 + HANDLE_DIST_PX);
    expect(handle.y).toBeCloseTo(50);
  });

  it.each([0, 0.4, 1.2, Math.PI, 5.9])(
    'keeps a constant pixel radius at %p rad',
    (angle) => {
      const handle = rotationHandleAt(SQUARE, angle, RECT);
      const distance = Math.hypot(handle.x - 100, handle.y - 50);

      expect(distance).toBeCloseTo(HANDLE_DIST_PX);
    },
  );
});

describe('PolygonRenderer', () => {
  describe('polygon', () => {
    it('traces every vertex in pixel space and closes the path', () => {
      const { ctx, ops } = fakeContext();

      new PolygonRenderer(ctx).polygon(SQUARE, 0, RECT, '#ff0000', false);

      expect(ops('moveTo')[0].args).toEqual([50, 25]);
      expect(ops('lineTo').map((call) => call.args)).toEqual([
        [150, 25],
        [150, 75],
        [50, 75],
      ]);
      expect(ops('closePath')).toHaveLength(1);
      expect(ops('fill')).toHaveLength(1);
      expect(ops('stroke')).toHaveLength(1);
    });

    it('draws the selected outline thicker', () => {
      const plain = fakeContext();
      const selected = fakeContext();

      new PolygonRenderer(plain.ctx).polygon(SQUARE, 0, RECT, '#ff0000', false);
      new PolygonRenderer(selected.ctx).polygon(
        SQUARE,
        0,
        RECT,
        '#ff0000',
        true,
      );

      expect(selected.ctx.lineWidth).toBeGreaterThan(plain.ctx.lineWidth);
    });

    it('restores full opacity after the translucent fill', () => {
      const { ctx } = fakeContext();

      new PolygonRenderer(ctx).polygon(SQUARE, 0, RECT, '#ff0000', false);

      expect(ctx.globalAlpha).toBe(1);
    });

    it('draws nothing for an empty point list', () => {
      const { ctx, calls } = fakeContext();

      new PolygonRenderer(ctx).polygon([], 0, RECT, '#ff0000', false);

      expect(calls).toHaveLength(0);
    });
  });

  describe('draft', () => {
    it('rubber-bands from the last placed vertex to the cursor', () => {
      const { ctx, ops } = fakeContext();
      const hover = { x: 180, y: 90 };

      new PolygonRenderer(ctx).draft([SQUARE[0], SQUARE[1]], hover, RECT);

      expect(ops('lineTo').at(-1)?.args).toEqual([hover.x, hover.y]);
    });

    it('omits the rubber band when there is no cursor position', () => {
      const { ctx, ops } = fakeContext();

      new PolygonRenderer(ctx).draft([SQUARE[0], SQUARE[1]], null, RECT);

      expect(ops('lineTo').map((call) => call.args)).toEqual([[150, 25]]);
    });

    it('marks the first vertex closable once it has a triangle', () => {
      const short = fakeContext();
      const closable = fakeContext();

      new PolygonRenderer(short.ctx).draft(
        SQUARE.slice(0, MIN_VERTICES - 1),
        null,
        RECT,
      );
      new PolygonRenderer(closable.ctx).draft(
        SQUARE.slice(0, MIN_VERTICES),
        null,
        RECT,
      );

      expect(short.ctx.fillStyle).not.toEqual(closable.ctx.fillStyle);
    });

    it('draws nothing before the first vertex is placed', () => {
      const { ctx, calls } = fakeContext();

      new PolygonRenderer(ctx).draft([], { x: 10, y: 10 }, RECT);

      expect(calls).toHaveLength(0);
    });
  });

  describe('handles', () => {
    it('draws one dot per vertex plus the rotation handle', () => {
      const { ctx, ops } = fakeContext();

      new PolygonRenderer(ctx).handles(SQUARE, 0, RECT);

      expect(ops('arc')).toHaveLength(SQUARE.length + 1);
    });

    it('runs the rotation arm from the centroid to the handle', () => {
      const { ctx, ops } = fakeContext();

      new PolygonRenderer(ctx).handles(SQUARE, 0, RECT);
      const handle = rotationHandleAt(SQUARE, 0, RECT);

      expect(ops('moveTo').at(-1)?.args).toEqual([100, 50]);
      expect(ops('lineTo').at(-1)?.args).toEqual([handle.x, handle.y]);
    });
  });

  it('clears in CSS pixels — the dpr transform is already on the context', () => {
    const { ctx, ops } = fakeContext();

    new PolygonRenderer(ctx).clear(RECT);

    expect(ops('clearRect')[0].args).toEqual([0, 0, RECT.width, RECT.height]);
  });
});
