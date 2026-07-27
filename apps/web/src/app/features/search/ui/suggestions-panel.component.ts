import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { QueryRecord } from '../data-access/query-record';

interface Segment {
  text: string;
  match: boolean;
}

interface SuggestionRow {
  record: QueryRecord;
  segments: Segment[];
}

@Component({
  selector: 'app-suggestions-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  template: `
    <ul
      class="panel"
      role="listbox"
      [id]="listboxId()"
      aria-label="Past searches"
    >
      @for (row of rows(); track row.record.query; let i = $index) {
        <li
          role="option"
          [id]="optionId(i)"
          [attr.aria-selected]="i === activeIndex()"
          [class.active]="i === activeIndex()"
          (mousedown)="$event.preventDefault(); picked.emit(row.record.query)"
          (mouseenter)="activeIndexChange.emit(i)"
        >
          <span class="text">
            @for (seg of row.segments; track $index) {
              @if (seg.match) {
                <mark>{{ seg.text }}</mark>
              } @else {
                <span>{{ seg.text }}</span>
              }
            }
          </span>
          <span class="count">
            {{ row.record.resultCount | number
            }}{{ row.record.exact ? '' : '+' }}
            <span class="sr-only">results previously found</span>
          </span>
        </li>
      }
    </ul>
  `,
  styles: [
    `
      .panel {
        list-style: none;
        margin: 6px 0 0;
        padding: 4px;
        background: var(--surface-1);
        border: 1px solid var(--border);
        border-radius: 10px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
      }
      li {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 9px 12px;
        border-radius: 7px;
        cursor: pointer;
      }
      li.active {
        background: var(--accent-ghost);
      }
      .text {
        flex: 1;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        color: var(--text);
      }
      mark {
        background: transparent;
        color: var(--accent);
        font-weight: 700;
      }
      .count {
        flex: none;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        color: var(--text-dim);
      }
      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        margin: -1px;
        padding: 0;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    `,
  ],
})
export class SuggestionsPanelComponent {
  readonly suggestions = input.required<QueryRecord[]>();

  readonly query = input('');
  readonly activeIndex = input(-1);

  readonly listboxId = input.required<string>();

  readonly picked = output<string>();
  readonly activeIndexChange = output<number>();

  optionId(index: number): string {
    return `${this.listboxId()}-option-${index}`;
  }

  protected readonly rows = computed<SuggestionRow[]>(() => {
    const needle = this.query().trim().toLowerCase();
    return this.suggestions().map((record) => ({
      record,
      segments: highlight(record.query, needle),
    }));
  });
}

function highlight(text: string, needle: string): Segment[] {
  if (!needle) return [{ text, match: false }];
  const at = text.toLowerCase().indexOf(needle);
  if (at < 0) return [{ text, match: false }];
  const segments: Segment[] = [];
  if (at > 0) segments.push({ text: text.slice(0, at), match: false });
  segments.push({ text: text.slice(at, at + needle.length), match: true });
  if (at + needle.length < text.length)
    segments.push({ text: text.slice(at + needle.length), match: false });
  return segments;
}
