import { createActionGroup, props } from '@ngrx/store';

export const QueriesActions = createActionGroup({
  source: 'Queries',
  events: {
    'Query Recorded': props<{
      query: string;
      tokens: string[];
      resultCount: number;
      exact: boolean;
      at: number;
    }>(),
  },
});
