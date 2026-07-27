import { intEnv, nodeEnv, portEnv, requiredStr, urlEnv } from '@task/common';
import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: nodeEnv(),
  SERVICE_NAME: requiredStr().default('service-a'),
  PORT: portEnv().default(3001),
  MONGO_URI: urlEnv(['mongodb:', 'mongodb+srv:']),
  MONGO_DB: requiredStr().default('task'),
  REDIS_URL: urlEnv(['redis:', 'rediss:']),
  SHUTDOWN_DRAIN_MS: intEnv({ min: 0, max: 60_000 }).default(0),
  OPENLIBRARY_BASE_URL: urlEnv(['http:', 'https:']).default(
    'https://openlibrary.org',
  ),
  OPENLIBRARY_USER_AGENT: requiredStr().default(
    'task-assignment/1.0 (contact@example.com)',
  ),
  INGEST_DATA_DIR: requiredStr().default('/data/ingest'),
  INGEST_MAX_UPLOAD_MB: intEnv({ min: 1, max: 2048 }).default(200),
});

export type Env = z.infer<typeof envSchema>;
