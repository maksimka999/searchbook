import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
} from '@angular/core';
import { BookVm } from '../../../core/api/book.models';

@Component({
  selector: 'app-result-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="thumb">
      @if (book().coverUrl && !broken()) {
        <img
          [src]="book().coverUrl"
          [alt]="'Cover of ' + book().title"
          loading="lazy"
          decoding="async"
          (error)="broken.set(true)"
        />
      } @else {
        <span class="placeholder" aria-hidden="true">📖</span>
      }
    </div>
    <div class="meta">
      <span class="title">{{ book().title }}</span>
      <span class="authors">{{ authorLine() }}</span>
    </div>
    @if (book().year !== null) {
      <span class="year">{{ book().year }}</span>
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        align-items: center;
        gap: 14px;
        height: 72px;
        padding: 0 16px;
        border-bottom: 1px solid var(--border);
        box-sizing: border-box;
      }
      :host(.interactive):hover {
        background: var(--surface-2);
        cursor: pointer;
      }
      :host(.interactive):focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: -2px;
      }
      .thumb {
        flex: none;
        width: 40px;
        height: 56px;
        border-radius: 4px;
        overflow: hidden;
        background: var(--surface-3);
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .thumb img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .placeholder {
        font-size: 20px;
        opacity: 0.5;
      }
      .meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .title {
        font-size: 15px;
        font-weight: 600;
        color: var(--text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .authors {
        font-size: 13px;
        color: var(--text-dim);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .year {
        flex: none;
        font-size: 13px;
        font-variant-numeric: tabular-nums;
        color: var(--text-dim);
      }
    `,
  ],
})
export class ResultRowComponent {
  readonly book = input.required<BookVm>();

  protected readonly broken = linkedSignal<BookVm, boolean>({
    source: this.book,
    computation: () => false,
  });

  protected authorLine(): string {
    const authors = this.book().authors;
    return authors.length ? authors.join(', ') : 'Unknown author';
  }
}
