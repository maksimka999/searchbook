import { Global, Module } from '@nestjs/common';
import type {
  DynamicModule,
  InjectionToken,
  OptionalFactoryDependency,
  Provider,
} from '@nestjs/common';
import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import type { ClientProxy } from '@nestjs/microservices';
import { EventPublisher } from './event-publisher';
import {
  MESSAGING_CLIENT,
  type MessagingModuleOptions,
} from './messaging.tokens';
import { redisTransportOptions } from './redis-transport';

export interface MessagingModuleAsyncOptions {
  imports?: DynamicModule['imports'];
  useFactory: (
    ...args: never[]
  ) => MessagingModuleOptions | Promise<MessagingModuleOptions>;
  inject?: (InjectionToken | OptionalFactoryDependency)[];
}

const MESSAGING_OPTIONS = Symbol('MESSAGING_OPTIONS');

@Global()
@Module({})
export class MessagingModule {
  static forRootAsync(options: MessagingModuleAsyncOptions): DynamicModule {
    const clientProvider: Provider = {
      provide: MESSAGING_CLIENT,
      useFactory: (config: MessagingModuleOptions): ClientProxy =>
        ClientProxyFactory.create({
          transport: Transport.REDIS,
          options: redisTransportOptions(config.url),
        }),
      inject: [MESSAGING_OPTIONS],
    };

    return {
      module: MessagingModule,
      imports: options.imports,
      providers: [
        {
          provide: MESSAGING_OPTIONS,
          useFactory: options.useFactory,
          inject: options.inject,
        },
        clientProvider,
        EventPublisher,
      ],
      exports: [EventPublisher, MESSAGING_CLIENT],
    };
  }
}
