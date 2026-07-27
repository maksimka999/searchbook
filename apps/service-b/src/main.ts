import { ConfigService } from '@nestjs/config';
import { Transport, type MicroserviceOptions } from '@nestjs/microservices';
import { bootstrap, runService } from '@task/common';
import { redisTransportOptions } from '@task/messaging';
import { PinoLoggerService } from '@task/observability';
import { AppModule } from './app/app.module';
import type { Env } from './config/env.schema';

bootstrap(() =>
  runService({
    module: AppModule,
    logger: (app) => app.get(PinoLoggerService),
    port: (app) =>
      app.get(ConfigService<Env, true>).get('PORT', { infer: true }),
    beforeListen: async (app) => {
      const config = app.get(ConfigService<Env, true>);

      app.connectMicroservice<MicroserviceOptions>({
        transport: Transport.REDIS,
        options: redisTransportOptions(
          config.get('REDIS_URL', { infer: true }),
        ),
      });

      await app.startAllMicroservices();
    },
    swagger: {
      title: 'Service B — logs & reports',
      description:
        'Consumes API events published by service A, stores them as logs and renders PDF reports from RedisTimeSeries.',
      tags: [
        { name: 'logs', description: 'Filterable, cursor-paginated event log' },
        {
          name: 'reports',
          description: 'PDF reports streamed from the Go report service',
        },
        {
          name: 'health',
          description: 'Liveness, readiness and dependency probes',
        },
      ],
    },
  }),
);
