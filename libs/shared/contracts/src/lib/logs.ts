import type { PaginationParams } from './pagination';

export type LogType = 'api_action' | 'error';

export interface LogEntry {
  eventId: string;

  requestId: string;
  service: string;
  type: LogType;

  route: string;
  method: string;
  status: number;
  durationMs: number;

  ts: number;
  message?: string;
}

export interface LogQueryParams extends PaginationParams {
  from?: string;

  to?: string;
  type?: LogType;
  service?: string;
  status?: number;
}

export interface LogStatsBucket {
  service: string;
  type: LogType;
  count: number;
  avgDurationMs: number;
}
