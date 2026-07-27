import {
  Inject,
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { HealthRegistry } from '@task/common';
import type { Collection, Db, Document, MongoClient } from 'mongodb';
import {
  MONGO_CLIENT,
  MONGO_OPTIONS,
  type MongoModuleOptions,
} from './mongo.tokens';

@Injectable()
export class MongoService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(MongoService.name);

  constructor(
    @Inject(MONGO_CLIENT) private readonly client: MongoClient,
    @Inject(MONGO_OPTIONS) private readonly options: MongoModuleOptions,
    @Optional() private readonly health?: HealthRegistry,
  ) {}

  onModuleInit(): void {
    this.health?.register({ name: 'mongo', probe: () => this.ping() });
  }

  getDb(): Db {
    return this.client.db(this.options.database);
  }

  getCollection<T extends Document>(name: string): Collection<T> {
    return this.getDb().collection<T>(name);
  }

  async ping(): Promise<boolean> {
    await this.getDb().command({ ping: 1 });
    return true;
  }

  async onApplicationShutdown(): Promise<void> {
    this.logger.log('closing MongoDB client');
    await this.client.close();
  }
}
