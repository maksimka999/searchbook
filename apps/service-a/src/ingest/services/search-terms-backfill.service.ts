import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { ObjectId } from 'mongodb';
import { BooksRepository } from '../repositories/books.repository';

const BATCH_SIZE = 1_000;

const MAX_BATCHES = 200;

@Injectable()
export class SearchTermsBackfillService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SearchTermsBackfillService.name);

  constructor(private readonly books: BooksRepository) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.run();
    } catch (error) {
      this.logger.error(
        `search-term backfill failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async run(): Promise<number> {
    let afterId: ObjectId | null = null;
    let repaired = 0;

    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const books = await this.books.pageMissingTerms(afterId, BATCH_SIZE);
      if (books.length === 0) {
        if (repaired > 0) {
          this.logger.log(
            `backfilled search terms for ${repaired} book(s) written before the field existed`,
          );
        }
        return repaired;
      }

      repaired += await this.books.backfillTerms(books);

      afterId = books[books.length - 1]._id;
    }

    this.logger.warn(
      `backfilled ${repaired} book(s) and stopped at the ${MAX_BATCHES}-batch ceiling; ` +
        'the remainder is repaired on the next start',
    );
    return repaired;
  }
}
