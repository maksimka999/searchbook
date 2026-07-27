import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

@Component({
  selector: 'app-search-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="field" [class.filled]="value().length > 0">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        />
      </svg>
      <input
        #input
        type="search"
        autocomplete="off"
        spellcheck="false"
        role="combobox"
        aria-autocomplete="list"
        aria-label="Search books"
        [attr.aria-expanded]="expanded()"
        [attr.aria-controls]="listboxId()"
        [attr.aria-activedescendant]="activeDescendant()"
        placeholder="Search books by title or author…"
        [value]="value()"
        (input)="onInput(input.value)"
        (keydown)="keyboard.emit($event)"
      />
      @if (value().length > 0) {
        <button
          type="button"
          class="clear"
          aria-label="Clear search"
          (click)="clear(input)"
        >
          ✕
        </button>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .field {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 14px;
        height: 52px;
        background: var(--surface-2);
        border: 1px solid var(--border);
        border-radius: 12px;
        transition:
          border-color 0.15s,
          box-shadow 0.15s;
      }
      .field:focus-within {
        border-color: var(--accent);
        box-shadow: 0 0 0 3px var(--accent-ghost);
      }
      .icon {
        width: 20px;
        height: 20px;
        color: var(--text-dim);
        flex: none;
      }
      input {
        flex: 1;
        min-width: 0;
        border: 0;
        outline: 0;
        background: transparent;
        color: var(--text);
        font-size: 16px;
      }
      input::placeholder {
        color: var(--text-dim);
      }
      input::-webkit-search-cancel-button {
        display: none;
      }
      .clear {
        flex: none;
        border: 0;
        background: transparent;
        color: var(--text-dim);
        cursor: pointer;
        font-size: 14px;
        padding: 4px;
        line-height: 1;
        border-radius: 6px;
      }
      .clear:hover {
        color: var(--text);
        background: var(--surface-3);
      }
    `,
  ],
})
export class SearchInputComponent {
  readonly value = input('');

  readonly listboxId = input.required<string>();

  readonly expanded = input(false);

  readonly activeDescendant = input<string | null>(null);

  readonly valueChanged = output<string>();

  readonly keyboard = output<KeyboardEvent>();

  protected onInput(next: string): void {
    this.valueChanged.emit(next);
  }

  protected clear(input: HTMLInputElement): void {
    this.valueChanged.emit('');

    input.focus();
  }
}
