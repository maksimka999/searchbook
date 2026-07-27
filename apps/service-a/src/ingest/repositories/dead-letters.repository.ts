import { Injectable } from '@nestjs/common';
import { BaseRepository, MongoService } from '@task/mongo';
import { COLLECTIONS } from '../collections';

export interface DeadLetterDocument {
  jobId: string;

  raw: unknown;
  error: string;
  ts: Date;
}

@Injectable()
export class DeadLettersRepository extends BaseRepository<DeadLetterDocument> {
  constructor(mongo: MongoService) {
    super(mongo.getCollection<DeadLetterDocument>(COLLECTIONS.deadLetters));
  }

  async record(entries: readonly DeadLetterDocument[]): Promise<void> {
    if (entries.length === 0) return;
    await this.insertMany([...entries]);
  }
}
