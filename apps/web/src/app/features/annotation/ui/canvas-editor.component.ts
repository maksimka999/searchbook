import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  angleOf,
  centroid,
  clampDelta,
  displayPoints,
  distance,
  hitTest,
  normalizedPose,
  toNormalized,
  translate,
  type Rect,
  type Vec2,
} from '../domain/geometry';
import {
  HIT_RADIUS_PX,
  MIN_VERTICES,
  PolygonRenderer,
  rotationHandleAt,
} from '../domain/polygon-renderer';
import { Polygon } from '../domain/polygon';

type EditorState =
  | { kind: 'idle' }
  | { kind: 'drawing'; draft: Vec2[]; hover: Vec2 | null }
  | {
      kind: 'dragging';
      id: string;
      startPointer: Vec2;
      startPoints: Vec2[];

      bounds: Vec2[];
      current: Vec2[];
    }
  | {
      kind: 'rotating';
      id: string;
      startAngle: number;
      origRotation: number;
      current: number;
    };

export interface PolygonDraft {
  points: Vec2[];
  rotation: number;
  fill: string;
}

@Component({
  selector: 'app-canvas-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #stage
      class="stage"
      tabindex="0"
      [class.drawing]="editorMode() === 'draw'"
      [class.broken]="broken()"
      (keydown)="onKeydown($event)"
    >
      <img
        #img
        [class.hidden]="broken()"
        [attr.src]="coverUrl()"
        alt="Book cover — draw annotations over it"
        (load)="onImageReady()"
        (error)="onImageError()"
      />
      <canvas #staticCanvas class="layer" aria-hidden="true"></canvas>
      <canvas
        #activeCanvas
        class="layer"
        role="application"
        [attr.aria-label]="ariaLabel()"
        (pointerdown)="onPointerDown($event)"
        (pointermove)="onPointerMove($event)"
        (pointerup)="onPointerUp($event)"
        (pointercancel)="onPointerUp($event)"
        (dblclick)="closeDraft()"
      ></canvas>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .stage {
        position: relative;
        width: 100%;
        outline: none;
        line-height: 0;
      }
      .stage.drawing .layer {
        cursor: crosshair;
      }
      .stage.broken {
        aspect-ratio: 2 / 3;
        background: var(--surface-3);
      }
      img {
        display: block;
        width: 100%;
        height: auto;
        user-select: none;
        -webkit-user-drag: none;
      }
      img.hidden {
        display: none;
      }
      .layer {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        touch-action: none;
      }
    `,
  ],
})
export class CanvasEditorComponent implements AfterViewInit, OnDestroy {
  readonly coverUrl = input.required<string | null>();
  readonly polygons = input.required<Polygon[]>();
  readonly editorMode = input.required<'draw' | 'select'>();
  readonly fill = input.required<string>();
  readonly selectedId = input<string | null>(null);

  readonly added = output<PolygonDraft>();
  readonly moved = output<{ id: string; points: Vec2[] }>();
  readonly rotated = output<{ id: string; rotation: number }>();
  readonly deleted = output<string>();
  readonly selectedChange = output<string | null>();

  private readonly stageRef =
    viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly imgRef =
    viewChild.required<ElementRef<HTMLImageElement>>('img');
  private readonly staticRef =
    viewChild.required<ElementRef<HTMLCanvasElement>>('staticCanvas');
  private readonly activeRef =
    viewChild.required<ElementRef<HTMLCanvasElement>>('activeCanvas');

  private staticLayer?: PolygonRenderer;
  private activeLayer?: PolygonRenderer;
  private resizeObserver!: ResizeObserver;

  private contexts: CanvasRenderingContext2D[] = [];

  private rect: Rect = { x: 0, y: 0, width: 0, height: 0 };
  private state: EditorState = { kind: 'idle' };
  private rafId = 0;

  private origin: Vec2 = { x: 0, y: 0 };

  private readonly ready = signal(false);

  protected readonly broken = signal(false);

  protected readonly ariaLabel = computed(() => {
    const count = this.polygons().length;
    const shapes = count === 1 ? '1 polygon' : `${count} polygons`;
    return this.editorMode() === 'draw'
      ? `Annotation canvas, draw mode. ${shapes} drawn. Click to place points, Enter to close, Escape to cancel.`
      : `Annotation canvas, select mode. ${shapes} drawn. Click a polygon to select, drag to move, Delete to remove.`;
  });

  constructor() {
    effect(() => {
      this.polygons();
      this.selectedId();
      if (this.ready()) this.drawStatic();
    });

    effect(() => {
      this.editorMode();
      this.state = { kind: 'idle' };
      if (this.ready()) {
        this.drawStatic();
        this.drawActive();
      }
    });
  }

  ngAfterViewInit(): void {
    const staticCtx = this.staticRef().nativeElement.getContext(
      '2d',
    ) as CanvasRenderingContext2D;
    const activeCtx = this.activeRef().nativeElement.getContext(
      '2d',
    ) as CanvasRenderingContext2D;

    this.contexts = [staticCtx, activeCtx];
    this.staticLayer = new PolygonRenderer(staticCtx);
    this.activeLayer = new PolygonRenderer(activeCtx);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.stageRef().nativeElement);

    if (!this.coverUrl()) {
      this.onImageError();
      return;
    }

    const img = this.imgRef().nativeElement;
    if (img.complete) {
      if (img.naturalWidth === 0) this.onImageError();
      else this.onImageReady();
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }

  protected onImageReady(): void {
    this.ready.set(true);
    this.resize();
    this.stageRef().nativeElement.focus({ preventScroll: true });
  }

  protected onImageError(): void {
    this.broken.set(true);
    this.onImageReady();
  }

  private resize(): void {
    if (this.contexts.length === 0) return;
    const stage = this.stageRef().nativeElement;
    const cssW = stage.clientWidth;
    const cssH = stage.clientHeight;
    if (cssW === 0 || cssH === 0) return;

    const dpr = window.devicePixelRatio || 1;
    for (const canvas of [
      this.staticRef().nativeElement,
      this.activeRef().nativeElement,
    ]) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    for (const ctx of this.contexts) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.rect = { x: 0, y: 0, width: cssW, height: cssH };
    this.cacheOrigin();
    this.drawStatic();
    this.drawActive();
  }

  private cacheOrigin(): void {
    const box = this.activeRef().nativeElement.getBoundingClientRect();
    this.origin = { x: box.left, y: box.top };
  }

  protected onPointerDown(event: PointerEvent): void {
    this.cacheOrigin();

    const p = this.pointer(event);

    if (this.editorMode() === 'draw') {
      const draft = this.state.kind === 'drawing' ? this.state.draft : [];
      if (
        draft.length >= MIN_VERTICES &&
        distance(p, this.pixelOf(draft[0])) <= HIT_RADIUS_PX
      ) {
        this.closeDraft();
        return;
      }
      this.state = {
        kind: 'drawing',
        draft: [...draft, toNormalized(p, this.rect)],
        hover: p,
      };
      this.drawActive();
      return;
    }

    const selected = this.selectedPolygon();

    const handle =
      selected &&
      rotationHandleAt(selected.points, selected.rotation, this.rect);
    if (selected && handle && distance(p, handle) <= HIT_RADIUS_PX) {
      const c = centroid(displayPoints(selected.points, 0, this.rect));
      this.state = {
        kind: 'rotating',
        id: selected.id,
        startAngle: angleOf(c, p),
        origRotation: selected.rotation,
        current: selected.rotation,
      };
      this.activeRef().nativeElement.setPointerCapture(event.pointerId);
      this.drawStatic();
      this.drawActive();
      return;
    }

    const hit = this.polygonAt(p);
    if (hit) {
      this.selectedChange.emit(hit.id);
      this.state = {
        kind: 'dragging',
        id: hit.id,
        startPointer: p,
        startPoints: hit.points.map((v) => ({ ...v })),
        bounds: normalizedPose(hit.points, hit.rotation, this.rect),
        current: hit.points.map((v) => ({ ...v })),
      };
      this.activeRef().nativeElement.setPointerCapture(event.pointerId);
      this.drawStatic();
      this.drawActive();
    } else {
      this.selectedChange.emit(null);
    }
  }

  protected onPointerMove(event: PointerEvent): void {
    const p = this.pointer(event);

    switch (this.state.kind) {
      case 'drawing':
        this.state = { ...this.state, hover: p };
        this.scheduleActive();
        break;
      case 'dragging': {
        const from = toNormalized(this.state.startPointer, this.rect);
        const to = toNormalized(p, this.rect);

        const delta = clampDelta(this.state.bounds, {
          x: to.x - from.x,
          y: to.y - from.y,
        });
        this.state = {
          ...this.state,
          current: translate(this.state.startPoints, delta),
        };
        this.scheduleActive();
        break;
      }
      case 'rotating': {
        const target = this.polygonById(this.state.id);
        if (!target) {
          this.state = { kind: 'idle' };
          this.scheduleActive();
          break;
        }
        const c = centroid(displayPoints(target.points, 0, this.rect));
        const rotation =
          this.state.origRotation + (angleOf(c, p) - this.state.startAngle);
        this.state = { ...this.state, current: rotation };
        this.scheduleActive();
        break;
      }
    }
  }

  protected onPointerUp(event: PointerEvent): void {
    this.activeRef().nativeElement.releasePointerCapture?.(event.pointerId);

    if (this.state.kind === 'dragging') {
      this.moved.emit({ id: this.state.id, points: this.state.current });
      this.state = { kind: 'idle' };

      this.drawStatic();
      this.drawActive();
    } else if (this.state.kind === 'rotating') {
      this.rotated.emit({ id: this.state.id, rotation: this.state.current });
      this.state = { kind: 'idle' };
      this.drawStatic();
      this.drawActive();
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (this.state.kind === 'drawing') {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.closeDraft();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.state = { kind: 'idle' };
        this.drawActive();
      }
      return;
    }

    if (
      (event.key === 'Delete' || event.key === 'Backspace') &&
      this.selectedId()
    ) {
      event.preventDefault();
      this.deleted.emit(this.selectedId() as string);
    }
  }

  protected closeDraft(): void {
    if (this.state.kind !== 'drawing' || this.state.draft.length < MIN_VERTICES)
      return;
    this.added.emit({
      points: this.state.draft,
      rotation: 0,
      fill: this.fill(),
    });
    this.state = { kind: 'idle' };
    this.drawStatic();
    this.drawActive();
  }

  private polygonAt(p: Vec2): Polygon | null {
    const polygons = this.polygons();
    for (let i = polygons.length - 1; i >= 0; i--) {
      if (hitTest(p, polygons[i].points, polygons[i].rotation, this.rect))
        return polygons[i];
    }
    return null;
  }

  private polygonById(id: string): Polygon | null {
    return this.polygons().find((poly) => poly.id === id) ?? null;
  }

  private selectedPolygon(): Polygon | null {
    const id = this.selectedId();
    return id ? this.polygonById(id) : null;
  }

  private gestureId(): string | null {
    return this.state.kind === 'dragging' || this.state.kind === 'rotating'
      ? this.state.id
      : null;
  }

  private pointer(event: PointerEvent): Vec2 {
    return {
      x: event.clientX - this.origin.x,
      y: event.clientY - this.origin.y,
    };
  }

  private pixelOf(v: Vec2): Vec2 {
    return displayPoints([v], 0, this.rect)[0];
  }

  private scheduleActive(): void {
    if (this.rafId) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = 0;
      this.drawActive();
    });
  }

  private drawStatic(): void {
    if (!this.staticLayer) return;
    this.staticLayer.clear(this.rect);

    const gestureId = this.gestureId();
    const selectedId = this.selectedId();

    for (const poly of this.polygons()) {
      if (poly.id === gestureId) continue;
      const selected = poly.id === selectedId;
      this.staticLayer.polygon(
        poly.points,
        poly.rotation,
        this.rect,
        poly.fill,
        selected,
      );
      if (selected)
        this.staticLayer.handles(poly.points, poly.rotation, this.rect);
    }
  }

  private drawActive(): void {
    if (!this.activeLayer) return;
    this.activeLayer.clear(this.rect);

    const state = this.state;
    if (state.kind === 'drawing') {
      this.activeLayer.draft(state.draft, state.hover, this.rect);
      return;
    }
    if (state.kind === 'idle') return;

    const poly = this.polygonById(state.id);
    if (!poly) return;

    const points = state.kind === 'dragging' ? state.current : poly.points;
    const rotation = state.kind === 'rotating' ? state.current : poly.rotation;

    this.activeLayer.polygon(points, rotation, this.rect, poly.fill, true);
    this.activeLayer.handles(points, rotation, this.rect);
  }
}
