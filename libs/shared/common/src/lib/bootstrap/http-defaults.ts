import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';

export interface HttpDefaultsOptions {
  globalPrefix: string;

  excludeFromPrefix?: string[];

  corsOrigin?: string | string[] | boolean;

  trustProxy?: number | boolean | string;
}

export function applyHttpDefaults(
  app: INestApplication,
  options: HttpDefaultsOptions,
): void {
  const {
    globalPrefix,
    excludeFromPrefix = ['health', 'health/live', 'health/ready'],
    corsOrigin = true,
    trustProxy = 1,
  } = options;

  (
    app.getHttpAdapter().getInstance() as {
      set(setting: string, value: unknown): void;
    }
  ).set('trust proxy', trustProxy);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.enableCors({ origin: corsOrigin, exposedHeaders: ['x-request-id'] });
  app.setGlobalPrefix(globalPrefix, { exclude: excludeFromPrefix });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.enableShutdownHooks();
}
