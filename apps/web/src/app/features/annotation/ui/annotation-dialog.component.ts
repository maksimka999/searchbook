import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { Store } from '@ngrx/store';
import { newId } from '../../../core/uid';
import { PolygonsActions } from '../data-access/polygons.actions';
import { selectPolygonsByImage } from '../data-access/polygons.selectors';
import { CanvasEditorComponent, PolygonDraft } from './canvas-editor.component';
import { EditorToolbarComponent } from './editor-toolbar.component';

export interface AnnotationDialogData {
  imageId: string;

  coverUrl: string | null;
  title: string;
}

const DEFAULT_FILL = '#2f6feb';

@Component({
  selector: 'app-annotation-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CanvasEditorComponent, EditorToolbarComponent],
  template: `
    <div class="dialog" [attr.aria-labelledby]="titleId">
      <header>
        <h2 [id]="titleId" [title]="data.title">{{ data.title }}</h2>
        <button
          type="button"
          class="close"
          aria-label="Close"
          (click)="dialogRef.close()"
        >
          ✕
        </button>
      </header>

      <app-editor-toolbar
        [mode]="mode()"
        [fill]="fill()"
        [canDelete]="selectedId() !== null"
        (modeChange)="mode.set($event)"
        (fillChange)="fill.set($event)"
        (deleteClicked)="deleteSelected()"
      />

      <app-canvas-editor
        [coverUrl]="data.coverUrl"
        [polygons]="polygons()"
        [editorMode]="mode()"
        [fill]="fill()"
        [selectedId]="selectedId()"
        (added)="onAdded($event)"
        (moved)="store.dispatch(PolygonsActions.polygonMoved($event))"
        (rotated)="store.dispatch(PolygonsActions.polygonRotated($event))"
        (deleted)="onDeleted($event)"
        (selectedChange)="selectedId.set($event)"
      />

      <p class="hint">
        @if (mode() === 'draw') {
          Click to place points; click the first point (or double-click / Enter)
          to close. Esc cancels.
        } @else {
          Click a polygon to select, drag to move, use the top handle to rotate.
          Del removes it.
        }
      </p>
    </div>
  `,
  styleUrl: './annotation-dialog.component.scss',
})
export class AnnotationDialogComponent {
  protected readonly data = inject<AnnotationDialogData>(DIALOG_DATA);
  protected readonly dialogRef = inject<DialogRef<void>>(DialogRef);
  protected readonly store = inject(Store);
  protected readonly PolygonsActions = PolygonsActions;

  protected readonly titleId = `annotation-dialog-title-${newId()}`;

  protected readonly mode = signal<'draw' | 'select'>('select');
  protected readonly fill = signal(DEFAULT_FILL);
  protected readonly selectedId = signal<string | null>(null);

  protected readonly polygons = this.store.selectSignal(
    selectPolygonsByImage(this.data.imageId),
  );

  protected onAdded(draft: PolygonDraft): void {
    this.store.dispatch(
      PolygonsActions.polygonAdded({
        polygon: {
          id: newId(),
          imageId: this.data.imageId,
          ...draft,
        },
      }),
    );
  }

  protected onDeleted(id: string): void {
    this.store.dispatch(PolygonsActions.polygonDeleted({ id }));
    this.selectedId.set(null);
  }

  protected deleteSelected(): void {
    const id = this.selectedId();
    if (id) this.onDeleted(id);
  }
}
