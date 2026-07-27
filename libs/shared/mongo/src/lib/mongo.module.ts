import { Global, Logger, Module } from '@nestjs/common';
import type {
  DynamicModule,
  InjectionToken,
  OptionalFactoryDependency,
  Provider,
} from '@nestjs/common';
import { MongoClient } from 'mongodb';
import {
  IndexInitService,
  IndexRegistry,
  type IndexDeclaration,
} from './index-registry';
import { MongoService } from './mongo.service';
import {
  MONGO_CLIENT,
  MONGO_OPTIONS,
  type MongoModuleOptions,
} from './mongo.tokens';

export interface MongoModuleAsyncOptions {
  imports?: DynamicModule['imports'];
  useFactory: (
    ...args: never[]
  ) => MongoModuleOptions | Promise<MongoModuleOptions>;
  inject?: (InjectionToken | OptionalFactoryDependency)[];
}

const INDEX_FEATURE = Symbol('MONGO_INDEX_FEATURE');

@Global()
@Module({})
export class MongoModule {
  static forRootAsync(options: MongoModuleAsyncOptions): DynamicModule {
    const optionsProvider: Provider = {
      provide: MONGO_OPTIONS,
      useFactory: options.useFactory,
      inject: options.inject,
    };

    const clientProvider: Provider = {
      provide: MONGO_CLIENT,
      useFactory: async (config: MongoModuleOptions): Promise<MongoClient> => {
        const client = new MongoClient(config.uri, {
          maxPoolSize: config.maxPoolSize ?? 20,
          serverSelectionTimeoutMS: config.serverSelectionTimeoutMs ?? 3_000,
          retryWrites: true,
        });

        await client.connect();
        Logger.log(
          `connected to MongoDB (db: ${config.database})`,
          MongoModule.name,
        );

        return client;
      },
      inject: [MONGO_OPTIONS],
    };

    return {
      module: MongoModule,
      imports: options.imports,
      providers: [
        optionsProvider,
        clientProvider,
        MongoService,
        IndexRegistry,
        IndexInitService,
      ],
      exports: [MongoService, IndexRegistry, MONGO_CLIENT],
    };
  }

  static forFeature(indexes: readonly IndexDeclaration[]): DynamicModule {
    return {
      module: MongoModule,
      providers: [
        {
          provide: INDEX_FEATURE,
          useFactory: (registry: IndexRegistry) => {
            registry.declare(...indexes);
            return true;
          },
          inject: [IndexRegistry],
        },
      ],
      exports: [INDEX_FEATURE],
    };
  }
}
