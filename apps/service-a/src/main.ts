import { ConfigService } from '@nestjs/config';
import { bootstrap, runService } from '@task/common';
import { PinoLoggerService } from '@task/observability';
import { AppModule } from './app/app.module';
import type { Env } from './config/env.schema';

bootstrap(() =>
  runService({
    module: AppModule,
    logger: (app) => app.get(PinoLoggerService),
    port: (app) =>
      app.get(ConfigService<Env, true>).get('PORT', { infer: true }),
    swagger: {
      title: 'Service A — ingest & search',
      description:
        'Fetches a public dataset to disk, streams it into MongoDB and serves a cursor-paginated search API.',
      tags: [
        {
          name: 'ingest',
          description: 'Dataset fetch, upload and job tracking',
        },
        {
          name: 'search',
          description: 'Indexed search with keyset pagination',
        },
        {
          name: 'health',
          description: 'Liveness, readiness and dependency probes',
        },
      ],
    },
  }),
);
