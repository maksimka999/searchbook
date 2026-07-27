import { Dialog } from '@angular/cdk/dialog';
import {
  ScrollingModule,
  CdkVirtualScrollViewport,
} from '@angular/cdk/scrolling';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Store } from '@ngrx/store';
import { BookVm } from '../../../core/api/book.models';
import { SearchActions } from '../data-access/search.actions';
import {
  selectError,
  selectHasMore,
  selectIsEmpty,
  selectLoadedCount,
  selectLoading,
  selectLoadingMore,
  selectPageError,
  selectQuery,
  selectResults,
} from '../data-access/search.selectors';
import { selectSuggestions } from '../data-access/suggestions.selectors';
import { ResultRowComponent } from '../ui/result-row.component';
import { SearchInputComponent } from '../ui/search-input.component';
import { SuggestionsPanelComponent } from '../ui/suggestions-panel.component';

const ITEM_SIZE = 72;

const PREFETCH_MARGIN = 10;

@Component({
  selector: 'app-search-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollingModule,
    SearchInputComponent,
    ResultRowComponent,
    SuggestionsPanelComponent,
  ],
  template: `
    <div class="page">
      <header class="head">
        <h1>Book search</h1>
        <div
          #typeahead
          class="typeahead"
          (focusin)="focused.set(true)"
          (focusout)="onFocusOut($event)"
        >
          <app-search-input
            [value]="query()"
            [listboxId]="listboxId"
            [expanded]="showSuggestions()"
            [activeDescendant]="activeDescendant()"
            (valueChanged)="onQueryChanged($event)"
            (keyboard)="onKeydown($event)"
          />
          @if (showSuggestions()) {
            <app-suggestions-panel
              class="suggestions"
              [listboxId]="listboxId"
              [suggestions]="suggestions()"
              [query]="query()"
              [activeIndex]="activeIndex()"
              (picked)="pick($event)"
              (activeIndexChange)="activeIndex.set($event)"
            />
          }
        </div>
      </header>

      <p class="sr-only" role="status" aria-live="polite">{{ status() }}</p>

      @if (error(); as message) {
        <div class="state error" role="alert">
          <p>{{ message }}</p>
          <button type="button" (click)="retry()">Retry</button>
        </div>
      } @else if (loading()) {
        <div class="state" aria-hidden="true">
          @for (row of skeletonRows; track row) {
            <div class="skeleton"></div>
          }
        </div>
      } @else if (empty()) {
        <div class="state muted">
          <p>No books match “{{ query() }}”.</p>
        </div>
      } @else if (results().length > 0) {
        <div class="list-wrap">
          <cdk-virtual-scroll-viewport [itemSize]="itemSize" class="list">
            <app-result-row
              *cdkVirtualFor="let book of results(); trackBy: trackByKey"
              [book]="book"
              class="interactive"
              role="button"
              tabindex="0"
              [attr.aria-label]="'Annotate ' + book.title"
              (click)="openBook(book)"
              (keydown.enter)="openBook(book)"
              (keydown.space)="$event.preventDefault(); openBook(book)"
            />
          </cdk-virtual-scroll-viewport>
          @if (loadingMore()) {
            <div class="skeleton in-list" aria-hidden="true"></div>
          } @else if (pageError(); as message) {
            <p class="page-error" role="alert">
              <span>{{ message }}</span>
              <button type="button" (click)="loadMore()">Try again</button>
            </p>
          }
        </div>
      } @else {
        <div class="state muted">
          <p>Start typing to search millions of books.</p>
        </div>
      }
    </div>
  `,
  styleUrl: './search-page.component.scss',
})
export class SearchPageComponent {
  private readonly store = inject(Store);
  private readonly dialog = inject(Dialog);

  private readonly viewport = viewChild(CdkVirtualScrollViewport);
  private readonly typeahead =
    viewChild.required<ElementRef<HTMLElement>>('typeahead');

  protected readonly itemSize = ITEM_SIZE;
  protected readonly skeletonRows = Array.from({ length: 8 }, (_, i) => i);

  protected readonly listboxId = 'search-suggestions';

  protected readonly query = this.store.selectSignal(selectQuery);
  protected readonly results = this.store.selectSignal(selectResults);
  protected readonly loading = this.store.selectSignal(selectLoading);
  protected readonly loadingMore = this.store.selectSignal(selectLoadingMore);
  protected readonly hasMore = this.store.selectSignal(selectHasMore);
  protected readonly error = this.store.selectSignal(selectError);
  protected readonly pageError = this.store.selectSignal(selectPageError);
  protected readonly empty = this.store.selectSignal(selectIsEmpty);
  private readonly loadedCount = this.store.selectSignal(selectLoadedCount);

  protected readonly suggestions = this.store.selectSignal(selectSuggestions);
  protected readonly focused = signal(false);
  protected readonly activeIndex = signal(-1);
  protected readonly showSuggestions = computed(
    () => this.focused() && this.suggestions().length > 0,
  );

  protected readonly activeDescendant = computed(() => {
    const index = this.activeIndex();
    return this.showSuggestions() && index >= 0
      ? `${this.listboxId}-option-${index}`
      : null;
  });

  protected readonly status = computed(() => {
    if (this.error()) return `Search failed. ${this.error()}`;
    if (this.loading()) return 'Searching…';
    if (this.empty()) return `No books match ${this.query()}.`;
    const count = this.loadedCount();
    return count > 0 ? `${count} results loaded.` : '';
  });

  constructor() {
    effect((onCleanup) => {
      const viewport = this.viewport();
      if (!viewport) return;
      const sub = viewport.renderedRangeStream.subscribe((range) => {
        if (
          this.hasMore() &&
          !this.loadingMore() &&
          range.end > this.loadedCount() - PREFETCH_MARGIN
        ) {
          this.loadMore();
        }
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected onQueryChanged(query: string): void {
    this.store.dispatch(SearchActions.queryChanged({ query }));

    this.focused.set(true);
    this.activeIndex.set(-1);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.showSuggestions()) return;
    const last = this.suggestions().length - 1;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.activeIndex.set(Math.min(this.activeIndex() + 1, last));
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.activeIndex.set(Math.max(this.activeIndex() - 1, -1));
        break;
      case 'Enter': {
        const index = this.activeIndex();
        if (index >= 0) {
          event.preventDefault();
          this.pick(this.suggestions()[index].query);
        }
        break;
      }
      case 'Escape':
        event.preventDefault();
        this.close();
        break;
    }
  }

  protected onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (!this.typeahead().nativeElement.contains(next)) this.close();
  }

  protected pick(query: string): void {
    this.store.dispatch(SearchActions.suggestionPicked({ query }));
    this.close();
  }

  protected loadMore(): void {
    this.store.dispatch(SearchActions.nextPageRequested());
  }

  protected retry(): void {
    this.store.dispatch(
      SearchActions.suggestionPicked({ query: this.query() }),
    );
  }

  protected async openBook(book: BookVm): Promise<void> {
    const { AnnotationDialogComponent } =
      await import('../../annotation/ui/annotation-dialog.component');
    this.dialog.open(AnnotationDialogComponent, {
      data: { imageId: book.key, coverUrl: book.coverUrl, title: book.title },
      autoFocus: false,
    });
  }

  protected trackByKey(_index: number, book: BookVm): string {
    return book.key;
  }

  private close(): void {
    this.focused.set(false);
    this.activeIndex.set(-1);
  }
}
