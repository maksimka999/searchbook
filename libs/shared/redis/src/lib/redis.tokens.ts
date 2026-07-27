import type { createClient } from 'redis';

export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

export const REDIS_OPTIONS = Symbol('REDIS_OPTIONS');

export type RedisClient = ReturnType<typeof createClient>;

export interface RedisModuleOptions {
  url: string;

  clientName?: string;
}
