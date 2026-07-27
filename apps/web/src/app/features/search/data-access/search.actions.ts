import { createActionGroup, emptyProps, props } from '@ngrx/store';
import { BookVm } from '../../../core/api/book.models';

export const SearchActions = createActionGroup({
  source: 'Search',
  events: {
    'Query Changed': props<{ query: string }>(),
    'Suggestion Picked': props<{ query: string }>(),
    'Next Page Requested': emptyProps(),
    'Search Succeeded': props<{
      query: string;
      books: BookVm[];
      nextCursor: string | null;
    }>(),
    'Search Failed': props<{ error: string }>(),
    'Page Succeeded': props<{
      query: string;
      books: BookVm[];
      nextCursor: string | null;
    }>(),
    'Page Failed': props<{ error: string }>(),
    'Results Cleared': emptyProps(),
    'Search Skipped': emptyProps(),
  },
});
