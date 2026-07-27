import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

@Component({
  selector: 'app-editor-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bar">
      <div class="modes" role="group" aria-label="Editor mode">
        <button
          type="button"
          [class.active]="mode() === 'select'"
          [attr.aria-pressed]="mode() === 'select'"
          (click)="modeChange.emit('select')"
        >
          ✋ Select
        </button>
        <button
          type="button"
          [class.active]="mode() === 'draw'"
          [attr.aria-pressed]="mode() === 'draw'"
          (click)="modeChange.emit('draw')"
        >
          ✏️ Draw
        </button>
      </div>

      <label class="fill">
        Fill
        <input
          type="color"
          [value]="fill()"
          (input)="fillChange.emit($any($event.target).value)"
          aria-label="Polygon fill colour"
        />
      </label>

      <button
        type="button"
        class="delete"
        [disabled]="!canDelete()"
        (click)="deleteClicked.emit()"
      >
        🗑 Delete
      </button>
    </div>
  `,
  styles: [
    `
      .bar {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
      }
      .modes {
        display: flex;
        gap: 4px;
      }
      button {
        padding: 7px 12px;
        border: 1px solid var(--border);
        border-radius: 8px;
        background: var(--surface-2);
        color: var(--text);
        font-size: 14px;
        cursor: pointer;
      }
      button.active {
        border-color: var(--accent);
        background: var(--accent-ghost);
        color: var(--accent);
      }
      button:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
      .fill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        margin-left: auto;
        font-size: 13px;
        color: var(--text-dim);
      }
      .fill input {
        width: 34px;
        height: 30px;
        padding: 0;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: none;
        cursor: pointer;
      }
    `,
  ],
})
export class EditorToolbarComponent {
  readonly mode = input.required<'draw' | 'select'>();
  readonly fill = input.required<string>();
  readonly canDelete = input.required<boolean>();

  readonly modeChange = output<'draw' | 'select'>();
  readonly fillChange = output<string>();
  readonly deleteClicked = output<void>();
}
