import { Global, Logger, Module } from '@nestjs/common';
import type {
  DynamicModule,
  InjectionToken,
  OptionalFactoryDependency,
  Provider,
} from '@nestjs/common';
import { createClient } from 'redis';
import {
  REDIS_CLIENT,
  REDIS_OPTIONS,
  type RedisClient,
  type RedisModuleOptions,
} from './redis.tokens';
import { RedisService } from './redis.service';
import { TimeSeriesService } from './time-series.service';

export interface RedisModuleAsyncOptions {
  imports?: DynamicModule['imports'];
  useFactory: (
    ...args: never[]
  ) => RedisModuleOptions | Promise<RedisModuleOptions>;
  inject?: (InjectionToken | OptionalFactoryDependency)[];
}

@Global()
@Module({})
export class RedisModule {
  static forRootAsync(options: RedisModuleAsyncOptions): DynamicModule {
    const optionsProvider: Provider = {
      provide: REDIS_OPTIONS,
      useFactory: options.useFactory,
      inject: options.inject,
    };

    const clientProvider: Provider = {
      provide: REDIS_CLIENT,
      useFactory: async (config: RedisModuleOptions): Promise<RedisClient> => {
        const logger = new Logger(RedisModule.name);
        const client = createClient({
          url: config.url,
          name: config.clientName,
        });

        client.on('error', (error: Error) =>
          logger.warn(`redis client error: ${error.message}`),
        );
        client.on('reconnecting', () => logger.warn('redis reconnecting'));

        await client.connect();
        logger.log(`connected to Redis (${config.url})`);

        return client;
      },
      inject: [REDIS_OPTIONS],
    };

    return {
      module: RedisModule,
      imports: options.imports,
      providers: [
        optionsProvider,
        clientProvider,
        RedisService,
        TimeSeriesService,
      ],
      exports: [RedisService, TimeSeriesService, REDIS_CLIENT],
    };
  }
}
