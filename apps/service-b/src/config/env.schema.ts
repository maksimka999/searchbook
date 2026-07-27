import { intEnv, nodeEnv, portEnv, requiredStr, urlEnv } from '@task/common';
import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: nodeEnv(),
  SERVICE_NAME: requiredStr().default('service-b'),
  PORT: portEnv().default(3002),
  MONGO_URI: urlEnv(['mongodb:', 'mongodb+srv:']),
  MONGO_DB: requiredStr().default('task'),
  REDIS_URL: urlEnv(['redis:', 'rediss:']),
  SHUTDOWN_DRAIN_MS: intEnv({ min: 0, max: 60_000 }).default(0),
  REPORT_GRPC_URL: requiredStr().default('report-svc:50051'),
  REPORT_GRPC_TIMEOUT_MS: intEnv({ min: 1_000, max: 300_000 }).default(30_000),
});

export type Env = z.infer<typeof envSchema>;
