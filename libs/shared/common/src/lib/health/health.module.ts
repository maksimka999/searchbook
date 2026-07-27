import { Global, Module } from '@nestjs/common';
import type {
  DynamicModule,
  InjectionToken,
  OptionalFactoryDependency,
} from '@nestjs/common';
import { HealthController } from './health.controller';
import { HEALTH_OPTIONS, type HealthModuleOptions } from './health.options';
import { HealthRegistry } from './health.registry';
import { AppLifecycle } from './lifecycle.service';

export interface HealthModuleAsyncOptions {
  imports?: DynamicModule['imports'];
  useFactory: (
    ...args: never[]
  ) => HealthModuleOptions | Promise<HealthModuleOptions>;
  inject?: (InjectionToken | OptionalFactoryDependency)[];
}

@Global()
@Module({})
export class HealthModule {
  static forRootAsync(options: HealthModuleAsyncOptions): DynamicModule {
    return {
      module: HealthModule,
      imports: options.imports,
      controllers: [HealthController],
      providers: [
        HealthRegistry,
        AppLifecycle,
        {
          provide: HEALTH_OPTIONS,
          useFactory: options.useFactory,
          inject: options.inject,
        },
      ],
      exports: [HealthRegistry, AppLifecycle],
    };
  }
}
