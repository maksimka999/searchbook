export const EVENT_PATTERNS = {
  API_ACTION: 'events.api-action',
} as const;

export type EventPattern = (typeof EVENT_PATTERNS)[keyof typeof EVENT_PATTERNS];
