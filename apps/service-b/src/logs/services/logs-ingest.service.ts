import { BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import type { ApiActionEvent } from '@task/messaging';
import {
  LogsRepository,
  type LogDocument,
} from '../repositories/logs.repository';

const FLUSH_SIZE = 500;

const FLUSH_INTERVAL_MS = 2_000;

@Injectable()
export class LogsIngestService implements BeforeApplicationShutdown {
  private readonly logger = new Logger(LogsIngestService.name);

  private buffer: LogDocument[] = [];
  private timer?: NodeJS.Timeout;

  private flushing: Promise<void> = Promise.resolve();

  constructor(private readonly logs: LogsRepository) {}

  enqueue(event: ApiActionEvent): void {
    this.buffer.push({ ...event, createdAt: new Date() });

    if (this.buffer.length >= FLUSH_SIZE) {
      void this.flush();
      return;
    }
    this.timer ??= setTimeout(() => void this.flush(), FLUSH_INTERVAL_MS);
  }

  private flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    if (this.buffer.length === 0) return this.flushing;

    const batch = this.buffer;
    this.buffer = [];

    this.flushing = this.flushing.then(async () => {
      try {
        const inserted = await this.logs.insertBatch(batch);
        this.logger.debug(`flushed ${inserted} log(s)`);
      } catch (error) {
        this.logger.error(
          `failed to flush ${batch.length} log(s): ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    });

    return this.flushing;
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.flush();
    await this.flushing;
  }
}
