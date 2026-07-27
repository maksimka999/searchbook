import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ApiPaginatedResponse } from '@task/common';
import type {
  LogEntry,
  LogStatsBucket,
  PaginatedResponse,
} from '@task/contracts';
import { LogEntryDto } from './dto/log-entry.dto';
import { LogQueryDto } from './dto/log-query.dto';
import { LogStatsBucketDto, LogStatsQueryDto } from './dto/log-stats.dto';
import { LogsService } from './logs.service';

@ApiTags('logs')
@Controller('logs')
@UseGuards(ThrottlerGuard)
export class LogsController {
  constructor(private readonly logs: LogsService) {}

  @Get()
  @ApiOperation({
    summary: 'Filterable, cursor-paginated event log',
    description:
      'Filters combine (all optional): `from`/`to` (ISO-8601) on event time, `type`, `service`, ' +
      '`status`. Results are ordered `{ ts: -1, _id: -1 }` — a stable, unique-tailed order.\n\n' +
      "To page: omit `cursor` for the first page, then pass each response's `nextCursor` back as " +
      '`cursor`. The cursor encodes the `[ts, _id]` of the last row, so pages are indexed range ' +
      'scans and new events arriving between requests never shift or duplicate results. A `null` ' +
      '`nextCursor` means the list is exhausted.',
  })
  @ApiPaginatedResponse(LogEntryDto, 'One page of log entries, newest first')
  @ApiBadRequestResponse({
    description: 'Malformed cursor or invalid query parameters',
  })
  list(@Query() query: LogQueryDto): Promise<PaginatedResponse<LogEntry>> {
    return this.logs.query(query);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Counts and mean latency per service and type',
    description:
      'A single `$group` aggregation over an optional `from`/`to` window — total events and mean ' +
      'handler duration for each `(service, type)` pair.',
  })
  @ApiOkResponse({ type: [LogStatsBucketDto] })
  @ApiBadRequestResponse({ description: 'Invalid query parameters' })
  stats(@Query() query: LogStatsQueryDto): Promise<LogStatsBucket[]> {
    return this.logs.stats(query);
  }
}
