import { Module } from '@nestjs/common';
import { MongoModule } from '@task/mongo';
import { LOG_INDEXES } from './collections';
import { EventsController } from './events.controller';
import { LogsController } from './logs.controller';
import { LogsService } from './logs.service';
import { LogsRepository } from './repositories/logs.repository';
import { LogsIngestService } from './services/logs-ingest.service';

@Module({
  imports: [MongoModule.forFeature(LOG_INDEXES)],
  controllers: [EventsController, LogsController],
  providers: [LogsService, LogsIngestService, LogsRepository],
})
export class LogsModule {}
