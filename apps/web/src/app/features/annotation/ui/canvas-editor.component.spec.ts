import { ComponentFixture, TestBed } from '@angular/core/testing';
import { rotationHandleAt } from '../domain/polygon-renderer';
import { Polygon } from '../domain/polygon';
import { CanvasEditorComponent, PolygonDraft } from './canvas-editor.component';
import type { Vec2 } from '../domain/geometry';

const WIDTH = 400;
const HEIGHT = 600;

function fakeContext(): CanvasRenderingContext2D {
  return {
    clearRect: jest.fn(),
    beginPath: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    closePath: jest.fn(),
    arc: jest.fn(),
    fill: jest.fn(),
    stroke: jest.fn(),
    setTransform: jest.fn(),
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
  } as unknown as CanvasRenderingContext2D;
}

function polygon(over: Partial<Polygon> = {}): Polygon {
  return {
    id: 'p1',
    imageId: '/works/OL1W',
    points: [
      { x: 0.25, y: 0.25 },
      { x: 0.75, y: 0.25 },
      { x: 0.75, y: 0.75 },
      { x: 0.25, y: 0.75 },
    ],
    rotation: 0,
    fill: '#2f6feb',
    ...over,
  };
}

describe('CanvasEditorComponent', () => {
  let fixture: ComponentFixture<CanvasEditorComponent>;
  let component: CanvasEditorComponent;
  let emitted: {
    added: PolygonDraft[];
    moved: { id: string; points: Vec2[] }[];
    rotated: { id: string; rotation: number }[];
    deleted: string[];
    selected: (string | null)[];
  };

  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeAll(() => {
    HTMLCanvasElement.prototype.getContext = jest.fn(() =>
      fakeContext(),
    ) as never;

    globalThis.ResizeObserver = class {
      observe = jest.fn();
      unobserve = jest.fn();
      disconnect = jest.fn();
    } as never;

    Object.assign(Element.prototype, {
      setPointerCapture: jest.fn(),
      releasePointerCapture: jest.fn(),
    });

    for (const [property, value] of [
      ['clientWidth', WIDTH],
      ['clientHeight', HEIGHT],
    ] as const) {
      Object.defineProperty(HTMLElement.prototype, property, {
        configurable: true,
        get: () => value,
      });
    }
  });

  afterAll(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    globalThis.ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CanvasEditorComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(CanvasEditorComponent);
    component = fixture.componentInstance;

    fixture.componentRef.setInput('coverUrl', null);
    fixture.componentRef.setInput('polygons', []);
    fixture.componentRef.setInput('editorMode', 'draw');
    fixture.componentRef.setInput('fill', '#2f6feb');
    fixture.componentRef.setInput('selectedId', null);

    emitted = { added: [], moved: [], rotated: [], deleted: [], selected: [] };
    component.added.subscribe((event) => emitted.added.push(event));
    component.moved.subscribe((event) => emitted.moved.push(event));
    component.rotated.subscribe((event) => emitted.rotated.push(event));
    component.deleted.subscribe((event) => emitted.deleted.push(event));
    component.selectedChange.subscribe((event) => emitted.selected.push(event));

    fixture.detectChanges();
  });

  function canvas(): HTMLCanvasElement {
    return fixture.nativeElement.querySelectorAll('canvas')[1];
  }

  function pointer(type: string, at: Vec2): void {
    const event = new MouseEvent(type, {
      clientX: at.x,
      clientY: at.y,
      bubbles: true,
    });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    canvas().dispatchEvent(event);
    fixture.detectChanges();
  }

  function keydown(key: string): void {
    fixture.nativeElement
      .querySelector('.stage')
      .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    fixture.detectChanges();
  }

  function setMode(mode: 'draw' | 'select'): void {
    fixture.componentRef.setInput('editorMode', mode);
    fixture.detectChanges();
  }

  function select(polygons: Polygon[], selectedId: string | null): void {
    fixture.componentRef.setInput('polygons', polygons);
    fixture.componentRef.setInput('selectedId', selectedId);
    fixture.detectChanges();
  }

  describe('drawing', () => {
    it('emits a polygon in normalized coordinates when the draft is closed', () => {
      pointer('pointerdown', { x: 100, y: 150 });
      pointer('pointerdown', { x: 300, y: 150 });
      pointer('pointerdown', { x: 300, y: 450 });
      canvas().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

      expect(emitted.added).toHaveLength(1);

      expect(emitted.added[0].points).toEqual([
        { x: 0.25, y: 0.25 },
        { x: 0.75, y: 0.25 },
        { x: 0.75, y: 0.75 },
      ]);
      expect(emitted.added[0]).toMatchObject({ rotation: 0, fill: '#2f6feb' });
    });

    it('closes the draft when the first vertex is clicked again', () => {
      pointer('pointerdown', { x: 100, y: 150 });
      pointer('pointerdown', { x: 300, y: 150 });
      pointer('pointerdown', { x: 300, y: 450 });

      pointer('pointerdown', { x: 104, y: 153 });

      expect(emitted.added).toHaveLength(1);
      expect(emitted.added[0].points).toHaveLength(3);
    });

    it('closes the draft on Enter', () => {
      pointer('pointerdown', { x: 100, y: 150 });
      pointer('pointerdown', { x: 300, y: 150 });
      pointer('pointerdown', { x: 300, y: 450 });
      keydown('Enter');

      expect(emitted.added).toHaveLength(1);
    });

    it('refuses to close a draft that is not yet a triangle', () => {
      pointer('pointerdown', { x: 100, y: 150 });
      pointer('pointerdown', { x: 300, y: 150 });
      keydown('Enter');

      expect(emitted.added).toEqual([]);
    });

    it('discards the draft on Escape', () => {
      pointer('pointerdown', { x: 100, y: 150 });
      pointer('pointerdown', { x: 300, y: 150 });
      pointer('pointerdown', { x: 300, y: 450 });
      keydown('Escape');
      keydown('Enter');

      expect(emitted.added).toEqual([]);
    });

    it('abandons the draft when the mode changes', () => {
      pointer('pointerdown', { x: 100, y: 150 });
      pointer('pointerdown', { x: 300, y: 150 });

      setMode('select');
      setMode('draw');

      pointer('pointerdown', { x: 100, y: 450 });
      pointer('pointerdown', { x: 200, y: 450 });
      keydown('Enter');

      expect(emitted.added).toEqual([]);
    });
  });

  describe('selecting and dragging', () => {
    beforeEach(() => {
      setMode('select');
      select([polygon()], null);
    });

    it('selects the polygon under the pointer', () => {
      pointer('pointerdown', { x: 200, y: 300 });

      expect(emitted.selected).toEqual(['p1']);
    });

    it('clears the selection when the click misses every polygon', () => {
      pointer('pointerdown', { x: 10, y: 10 });

      expect(emitted.selected).toEqual([null]);
    });

    it('emits the moved points once, on pointer up', () => {
      pointer('pointerdown', { x: 200, y: 300 });
      pointer('pointermove', { x: 240, y: 300 });
      pointer('pointermove', { x: 280, y: 360 });

      expect(emitted.moved).toEqual([]);

      pointer('pointerup', { x: 280, y: 360 });

      expect(emitted.moved).toHaveLength(1);
      expect(emitted.moved[0].id).toBe('p1');

      expect(emitted.moved[0].points[0].x).toBeCloseTo(0.45, 10);
      expect(emitted.moved[0].points[0].y).toBeCloseTo(0.35, 10);
    });

    it('measures the delta from the start of the drag, not the previous frame', () => {
      pointer('pointerdown', { x: 200, y: 300 });
      pointer('pointermove', { x: 260, y: 300 });
      pointer('pointermove', { x: 220, y: 300 });
      pointer('pointerup', { x: 220, y: 300 });

      expect(emitted.moved[0].points[0].x).toBeCloseTo(0.3, 10);
    });

    it('stops the polygon at the edge of the image', () => {
      pointer('pointerdown', { x: 200, y: 300 });
      pointer('pointermove', { x: 5000, y: 5000 });
      pointer('pointerup', { x: 5000, y: 5000 });

      for (const point of emitted.moved[0].points) {
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(1);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThanOrEqual(1);
      }

      const xs = emitted.moved[0].points.map((p) => p.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.5, 10);
    });

    it('ignores a stray pointer up with no gesture in progress', () => {
      pointer('pointerup', { x: 200, y: 300 });

      expect(emitted.moved).toEqual([]);
      expect(emitted.rotated).toEqual([]);
    });
  });

  describe('rotating', () => {
    const shape = polygon();

    beforeEach(() => {
      setMode('select');
      select([shape], 'p1');
    });

    it('rotates from the handle the renderer draws', () => {
      const rect = { x: 0, y: 0, width: WIDTH, height: HEIGHT };

      const handle = rotationHandleAt(shape.points, shape.rotation, rect);

      pointer('pointerdown', handle);

      pointer('pointermove', { x: 200 + 100, y: 300 });
      pointer('pointerup', { x: 200 + 100, y: 300 });

      expect(emitted.rotated).toHaveLength(1);
      expect(emitted.rotated[0].id).toBe('p1');
      expect(emitted.rotated[0].rotation).toBeCloseTo(Math.PI / 2, 6);

      expect(emitted.moved).toEqual([]);
    });

    it('drags instead of rotating when the handle is not grabbed', () => {
      pointer('pointerdown', { x: 200, y: 300 });
      pointer('pointermove', { x: 220, y: 300 });
      pointer('pointerup', { x: 220, y: 300 });

      expect(emitted.rotated).toEqual([]);
      expect(emitted.moved).toHaveLength(1);
    });
  });

  describe('deleting', () => {
    beforeEach(() => {
      setMode('select');
      select([polygon()], 'p1');
    });

    it.each(['Delete', 'Backspace'])('removes the selection on %s', (key) => {
      keydown(key);

      expect(emitted.deleted).toEqual(['p1']);
    });

    it('does nothing when there is no selection', () => {
      select([polygon()], null);

      keydown('Delete');

      expect(emitted.deleted).toEqual([]);
    });
  });
});
