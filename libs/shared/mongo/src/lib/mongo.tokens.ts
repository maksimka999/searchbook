export const MONGO_CLIENT = Symbol('MONGO_CLIENT');

export const MONGO_OPTIONS = Symbol('MONGO_OPTIONS');

export interface MongoModuleOptions {
  uri: string;
  database: string;

  maxPoolSize?: number;

  serverSelectionTimeoutMs?: number;
}
