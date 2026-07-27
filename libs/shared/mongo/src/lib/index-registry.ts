import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type {
  CreateIndexesOptions,
  IndexSpecification,
  MongoServerError,
} from 'mongodb';
import { MongoService } from './mongo.service';

export interface IndexDeclaration {
  collection: string;
  spec: IndexSpecification;
  options?: CreateIndexesOptions;
}

@Injectable()
export class IndexRegistry {
  private readonly declarations: IndexDeclaration[] = [];

  declare(...declarations: IndexDeclaration[]): void {
    this.declarations.push(...declarations);
  }

  all(): readonly IndexDeclaration[] {
    return this.declarations;
  }
}

const INDEX_CONFLICT_CODES = new Set([85, 86]);

@Injectable()
export class IndexInitService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IndexInitService.name);

  constructor(
    private readonly registry: IndexRegistry,
    private readonly mongo: MongoService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const declarations = this.registry.all();
    if (declarations.length === 0) return;

    for (const { collection, spec, options } of declarations) {
      try {
        const name = await this.mongo
          .getCollection(collection)
          .createIndex(spec, options);
        this.logger.log(`index ready: ${collection}.${name}`);
      } catch (error) {
        if (isIndexConflict(error)) {
          this.logger.warn(
            `index on ${collection} conflicts with an existing one — drop it to apply the new definition: ${
              (error as Error).message
            }`,
          );
          continue;
        }
        throw error;
      }
    }
  }
}

function isIndexConflict(error: unknown): boolean {
  const code = (error as MongoServerError | undefined)?.code;
  return typeof code === 'number' && INDEX_CONFLICT_CODES.has(code);
}
