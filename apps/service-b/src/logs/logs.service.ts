import { Injectable } from '@nestjs/common';
import type {
  LogEntry,
  LogStatsBucket,
  PaginatedResponse,
} from '@task/contracts';
import type { WithId } from 'mongodb';
import type { LogStatsQueryDto } from './dto/log-stats.dto';
import type { LogQueryDto } from './dto/log-query.dto';
import {
  LogsRepository,
  type LogDocument,
} from './repositories/logs.repository';

@Injectable()
export class LogsService {
  constructor(private readonly logs: LogsRepository) {}

  async query(dto: LogQueryDto): Promise<PaginatedResponse<LogEntry>> {
    const page = await this.logs.query(dto);
    return { items: page.items.map(toLogEntry), nextCursor: page.nextCursor };
  }

  stats(dto: LogStatsQueryDto): Promise<LogStatsBucket[]> {
    return this.logs.stats({
      fromMs: dto.from !== undefined ? Date.parse(dto.from) : undefined,
      toMs: dto.to !== undefined ? Date.parse(dto.to) : undefined,
    });
  }
}

function toLogEntry({
  _id,
  createdAt,
  ...entry
}: WithId<LogDocument>): LogEntry {
  void _id;
  void createdAt;
  return entry;
}
