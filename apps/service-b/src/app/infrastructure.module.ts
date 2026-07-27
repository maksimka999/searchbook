import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { HealthModule, createEnvValidator } from '@task/common';
import { MessagingModule } from '@task/messaging';
import { MongoModule } from '@task/mongo';
import { ObservabilityModule } from '@task/observability';
import { RedisModule } from '@task/redis';
import { envSchema, type Env } from '../config/env.schema';

type Config = ConfigService<Env, true>;

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: createEnvValidator(envSchema),
    }),
    HealthModule.forRootAsync({
      useFactory: (config: Config) => ({
        serviceName: config.get('SERVICE_NAME', { infer: true }),
        drainMs: config.get('SHUTDOWN_DRAIN_MS', { infer: true }),
      }),
      inject: [ConfigService],
    }),
    ObservabilityModule.forRootAsync({
      useFactory: (config: Config) => ({
        serviceName: config.get('SERVICE_NAME', { infer: true }),
        logLevel:
          config.get('NODE_ENV', { infer: true }) === 'production'
            ? 'info'
            : 'debug',
      }),
      inject: [ConfigService],
    }),
    MongoModule.forRootAsync({
      useFactory: (config: Config) => ({
        uri: config.get('MONGO_URI', { infer: true }),
        database: config.get('MONGO_DB', { infer: true }),
      }),
      inject: [ConfigService],
    }),
    RedisModule.forRootAsync({
      useFactory: (config: Config) => ({
        url: config.get('REDIS_URL', { infer: true }),
        clientName: config.get('SERVICE_NAME', { infer: true }),
      }),
      inject: [ConfigService],
    }),
    MessagingModule.forRootAsync({
      useFactory: (config: Config) => ({
        url: config.get('REDIS_URL', { infer: true }),
      }),
      inject: [ConfigService],
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
  ],
})
export class InfrastructureModule {}
