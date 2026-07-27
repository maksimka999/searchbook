import {
  Inject,
  Injectable,
  Logger,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { MESSAGING_CLIENT } from './messaging.tokens';
import type { ApiActionEvent } from './events';
import { EVENT_PATTERNS } from './patterns';

@Injectable()
export class EventPublisher implements OnApplicationShutdown {
  private readonly logger = new Logger(EventPublisher.name);

  constructor(@Inject(MESSAGING_CLIENT) private readonly client: ClientProxy) {}

  publishApiAction(event: ApiActionEvent): void {
    this.publish(EVENT_PATTERNS.API_ACTION, event);
  }

  private publish(pattern: string, payload: unknown): void {
    try {
      this.client.emit(pattern, payload).subscribe({
        error: (error: Error) =>
          this.logger.warn(`publish ${pattern} failed: ${error.message}`),
      });
    } catch (error) {
      this.logger.warn(
        `publish ${pattern} threw: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
  }
}
