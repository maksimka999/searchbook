import { Logger } from '@nestjs/common';
import type { INestApplication, Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { applyHttpDefaults, type HttpDefaultsOptions } from './http-defaults';
import { setupSwagger, type SwaggerOptions } from './swagger';

export interface RunServiceOptions {
  module: Type<unknown>;

  port: (app: INestApplication) => number;
  http?: Omit<HttpDefaultsOptions, 'globalPrefix'> & { globalPrefix?: string };
  swagger: SwaggerOptions;

  beforeListen?: (app: INestApplication) => Promise<void> | void;

  logger?: (
    app: INestApplication,
  ) => Parameters<INestApplication['useLogger']>[0];
}

export async function runService(
  options: RunServiceOptions,
): Promise<INestApplication> {
  const app = await NestFactory.create(options.module, { bufferLogs: true });

  if (options.logger) app.useLogger(options.logger(app));

  applyHttpDefaults(app, { globalPrefix: 'api', ...options.http });
  setupSwagger(app, options.swagger);

  await options.beforeListen?.(app);

  const port = options.port(app);
  await app.listen(port);

  Logger.log(
    `listening on :${port} — docs at http://localhost:${port}/docs`,
    'Bootstrap',
  );

  return app;
}

export function bootstrap(main: () => Promise<unknown>): void {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
