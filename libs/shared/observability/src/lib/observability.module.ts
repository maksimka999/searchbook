import {
  Global,
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import type {
  DynamicModule,
  InjectionToken,
  OptionalFactoryDependency,
} from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { MetricsInterceptor } from './metrics.interceptor';
import {
  OBSERVABILITY_OPTIONS,
  type ObservabilityModuleOptions,
} from './observability.tokens';
import { PinoLoggerService } from './pino-logger.service';
import { RequestContextMiddleware } from './request-context.middleware';
import { RequestContextService } from './request-context.service';

export interface ObservabilityModuleAsyncOptions {
  imports?: DynamicModule['imports'];
  useFactory: (
    ...args: never[]
  ) => ObservabilityModuleOptions | Promise<ObservabilityModuleOptions>;
  inject?: (InjectionToken | OptionalFactoryDependency)[];
}

@Global()
@Module({})
export class ObservabilityModule implements NestModule {
  static forRootAsync(options: ObservabilityModuleAsyncOptions): DynamicModule {
    return {
      module: ObservabilityModule,
      imports: options.imports,
      providers: [
        {
          provide: OBSERVABILITY_OPTIONS,
          useFactory: options.useFactory,
          inject: options.inject,
        },
        RequestContextService,
        PinoLoggerService,
        RequestContextMiddleware,
        { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
      exports: [
        RequestContextService,
        PinoLoggerService,
        OBSERVABILITY_OPTIONS,
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*path');
  }
}
