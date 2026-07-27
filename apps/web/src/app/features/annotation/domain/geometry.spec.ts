import {
  angleOf,
  centroid,
  clampDelta,
  displayPoints,
  distance,
  hitTest,
  normalizedPose,
  pointInPolygon,
  rotate,
  toNormalized,
  toPixel,
  translate,
  type Rect,
  type Vec2,
} from './geometry';

const RECT: Rect = { x: 100, y: 50, width: 300, height: 400 };
const SQUARE: Vec2[] = [
  { x: 0.2, y: 0.2 },
  { x: 0.8, y: 0.2 },
  { x: 0.8, y: 0.8 },
  { x: 0.2, y: 0.8 },
];

describe('geometry', () => {
  describe('centroid', () => {
    it('averages the vertices', () => {
      expect(centroid(SQUARE)).toEqual({ x: 0.5, y: 0.5 });
    });

    it('is safe on an empty polygon', () => {
      expect(centroid([])).toEqual({ x: 0, y: 0 });
    });
  });

  describe('toPixel / toNormalized', () => {
    it('round-trips through the image rectangle', () => {
      for (const p of SQUARE) {
        const back = toNormalized(toPixel(p, RECT), RECT);
        expect(back.x).toBeCloseTo(p.x, 10);
        expect(back.y).toBeCloseTo(p.y, 10);
      }
    });

    it('places a normalized point at the expected pixel', () => {
      expect(toPixel({ x: 0.5, y: 0.5 }, RECT)).toEqual({ x: 250, y: 250 });
    });
  });

  describe('rotate', () => {
    it('a quarter turn maps +x to +y around the centre', () => {
      const r = rotate({ x: 1, y: 0 }, { x: 0, y: 0 }, Math.PI / 2);
      expect(r.x).toBeCloseTo(0, 10);
      expect(r.y).toBeCloseTo(1, 10);
    });

    it('leaves the centre fixed', () => {
      const c = { x: 3, y: 7 };
      expect(rotate(c, c, 1.23)).toEqual(c);
    });
  });

  describe('translate', () => {
    it('shifts every vertex by the delta', () => {
      const moved = translate(SQUARE, { x: 0.1, y: -0.05 });
      expect(moved[0]).toEqual({
        x: 0.30000000000000004,
        y: 0.15000000000000002,
      });
      expect(moved).toHaveLength(SQUARE.length);
    });
  });

  describe('displayPoints', () => {
    it('with no rotation is a plain projection to pixels', () => {
      expect(displayPoints(SQUARE, 0, RECT)).toEqual(
        SQUARE.map((p) => toPixel(p, RECT)),
      );
    });

    it('preserves side lengths under rotation on a non-square rect (no shear)', () => {
      const plain = displayPoints(SQUARE, 0, RECT);
      const turned = displayPoints(SQUARE, Math.PI / 3, RECT);
      const sideBefore = distance(plain[0], plain[1]);
      const sideAfter = distance(turned[0], turned[1]);
      expect(sideAfter).toBeCloseTo(sideBefore, 6);
    });

    it('keeps the centroid put under rotation', () => {
      const before = centroid(displayPoints(SQUARE, 0, RECT));
      const after = centroid(displayPoints(SQUARE, 1.1, RECT));
      expect(after.x).toBeCloseTo(before.x, 6);
      expect(after.y).toBeCloseTo(before.y, 6);
    });
  });

  describe('pointInPolygon', () => {
    const pixels = displayPoints(SQUARE, 0, RECT);

    it('detects the centroid as inside', () => {
      expect(pointInPolygon(centroid(pixels), pixels)).toBe(true);
    });

    it('rejects a point well outside', () => {
      expect(pointInPolygon({ x: 0, y: 0 }, pixels)).toBe(false);
    });
  });

  describe('angleOf', () => {
    it('reads cardinal directions', () => {
      const c = { x: 0, y: 0 };
      expect(angleOf(c, { x: 1, y: 0 })).toBeCloseTo(0, 10);
      expect(angleOf(c, { x: 0, y: 1 })).toBeCloseTo(Math.PI / 2, 10);
    });
  });

  describe('clampDelta', () => {
    it('passes a delta through untouched while the shape stays inside', () => {
      expect(clampDelta(SQUARE, { x: 0.1, y: -0.1 })).toEqual({
        x: 0.1,
        y: -0.1,
      });
    });

    it('stops the leading edge exactly at the boundary', () => {
      const delta = clampDelta(SQUARE, { x: 5, y: -5 });
      expect(delta.x).toBeCloseTo(0.2, 10);
      expect(delta.y).toBeCloseTo(-0.2, 10);
    });

    it('keeps the shape rigid rather than squashing it against the edge', () => {
      const moved = translate(SQUARE, clampDelta(SQUARE, { x: 5, y: 0 }));
      const width =
        Math.max(...moved.map((p) => p.x)) - Math.min(...moved.map((p) => p.x));
      expect(width).toBeCloseTo(0.6, 10);
      expect(Math.max(...moved.map((p) => p.x))).toBeCloseTo(1, 10);
    });

    it('pins the leading edge for a polygon wider than the image', () => {
      const oversized: Vec2[] = [
        { x: -0.5, y: 0.2 },
        { x: 1.5, y: 0.2 },
        { x: 1.5, y: 0.8 },
      ];
      const delta = clampDelta(oversized, { x: 10, y: 0 });

      expect(Number.isFinite(delta.x)).toBe(true);
      expect(delta.x).toBeCloseTo(0.5, 10);
    });

    it('leaves an empty polygon alone instead of returning NaN', () => {
      expect(clampDelta([], { x: 0.3, y: 0.3 })).toEqual({ x: 0.3, y: 0.3 });
    });

    it('bounds the rotated pose, not the stored points', () => {
      const bar: Vec2[] = [
        { x: 0.1, y: 0.45 },
        { x: 0.9, y: 0.45 },
        { x: 0.9, y: 0.55 },
        { x: 0.1, y: 0.55 },
      ];
      const upright = clampDelta(normalizedPose(bar, 0, RECT), { x: 0, y: 5 });
      const turned = clampDelta(normalizedPose(bar, Math.PI / 2, RECT), {
        x: 0,
        y: 5,
      });

      expect(upright.y).toBeCloseTo(0.45, 10);
      expect(turned.y).toBeLessThan(upright.y);
      expect(turned.y).toBeGreaterThanOrEqual(0);
    });
  });

  describe('normalizedPose', () => {
    it('is a no-op for an unrotated polygon', () => {
      expect(normalizedPose(SQUARE, 0, RECT)).toEqual(SQUARE);
    });

    it('copies rather than aliasing the caller’s array', () => {
      expect(normalizedPose(SQUARE, 0, RECT)).not.toBe(SQUARE);
    });

    it('round-trips a rotation through pixel space and back', () => {
      const posed = normalizedPose(SQUARE, Math.PI / 2, RECT);

      expect(posed).toHaveLength(SQUARE.length);
      expect(posed).not.toEqual(SQUARE);
    });
  });

  describe('hitTest', () => {
    it('hits the centre of an unrotated polygon', () => {
      expect(hitTest({ x: 250, y: 250 }, SQUARE, 0, RECT)).toBe(true);
    });

    it('misses a point outside the polygon', () => {
      expect(hitTest({ x: 110, y: 60 }, SQUARE, 0, RECT)).toBe(false);
    });

    it('follows the polygon when it is rotated', () => {
      const tall: Vec2[] = [
        { x: 0.45, y: 0.1 },
        { x: 0.55, y: 0.1 },
        { x: 0.55, y: 0.9 },
        { x: 0.45, y: 0.9 },
      ];
      const probe = toPixel({ x: 0.8, y: 0.5 }, RECT);
      expect(hitTest(probe, tall, 0, RECT)).toBe(false);
      expect(hitTest(probe, tall, Math.PI / 2, RECT)).toBe(true);
    });
  });
});
