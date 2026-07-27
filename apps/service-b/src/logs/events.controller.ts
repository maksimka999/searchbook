import { Controller, Logger } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { EVENT_PATTERNS, parseApiActionEvent } from '@task/messaging';
import { LogsIngestService } from './services/logs-ingest.service';

@Controller()
export class EventsController {
  private readonly logger = new Logger(EventsController.name);

  constructor(private readonly ingest: LogsIngestService) {}

  @EventPattern(EVENT_PATTERNS.API_ACTION)
  handleApiAction(@Payload() payload: unknown): void {
    const parsed = parseApiActionEvent(payload);
    if (!parsed.ok) {
      this.logger.warn(`dropping malformed api-action event: ${parsed.reason}`);
      return;
    }
    this.ingest.enqueue(parsed.event);
  }
}
