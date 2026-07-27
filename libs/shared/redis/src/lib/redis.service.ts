import {
  Inject,
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { HealthRegistry } from '@task/common';
import { REDIS_CLIENT, type RedisClient } from './redis.tokens';

@Injectable()
export class RedisService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(RedisService.name);

  constructor(
    @Inject(REDIS_CLIENT) private readonly redisClient: RedisClient,
    @Optional() private readonly health?: HealthRegistry,
  ) {}

  onModuleInit(): void {
    this.health?.register({ name: 'redis', probe: () => this.ping() });
  }

  get client(): RedisClient {
    return this.redisClient;
  }

  async ping(): Promise<boolean> {
    return (await this.redisClient.ping()) === 'PONG';
  }

  async onApplicationShutdown(): Promise<void> {
    this.logger.log('closing Redis client');

    await this.redisClient.quit().catch(() => this.redisClient.destroy());
  }
}
