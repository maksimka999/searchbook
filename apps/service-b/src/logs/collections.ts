import type { IndexDeclaration } from '@task/mongo';

export const COLLECTIONS = {
  logs: 'logs',
} as const;

export const LOG_RETENTION_SECONDS = 7 * 24 * 60 * 60;

export const LOG_INDEXES: IndexDeclaration[] = [
  {
    collection: COLLECTIONS.logs,
    spec: { ts: -1, _id: -1 },
    options: { name: 'logs_ts_id' },
  },
  {
    collection: COLLECTIONS.logs,
    spec: { type: 1, ts: -1, _id: -1 },
    options: { name: 'logs_type_ts_id' },
  },
  {
    collection: COLLECTIONS.logs,
    spec: { service: 1, ts: -1, _id: -1 },
    options: { name: 'logs_service_ts_id' },
  },
  {
    collection: COLLECTIONS.logs,
    spec: { createdAt: 1 },
    options: { name: 'logs_ttl', expireAfterSeconds: LOG_RETENTION_SECONDS },
  },
];
