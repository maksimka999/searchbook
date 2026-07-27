import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { LogEntry, LogType } from '@task/contracts';

export class LogEntryDto implements LogEntry {
  @ApiProperty({
    example: 'e1a1382b-4bbd-423b-b685-42aa9a262c56',
    description: 'Unique per event.',
  })
  eventId!: string;

  @ApiProperty({
    example: '38ff85ab-0b53-42d1-b4ba-e32912a9c899',
    description:
      'Correlates every log line produced while handling one browser request.',
  })
  requestId!: string;

  @ApiProperty({ example: 'service-a' })
  service!: string;

  @ApiProperty({ enum: ['api_action', 'error'], example: 'error' })
  type!: LogType;

  @ApiProperty({
    example: '/ingest/jobs/:id',
    description: 'Controller route template, never the raw URL.',
  })
  route!: string;

  @ApiProperty({ example: 'GET' })
  method!: string;

  @ApiProperty({ example: 404 })
  status!: number;

  @ApiProperty({ example: 6.87 })
  durationMs!: number;

  @ApiProperty({
    example: 1784881351549,
    description: 'Event time in Unix milliseconds.',
  })
  ts!: number;

  @ApiPropertyOptional({
    example: 'Ingest job deadbeef… not found',
    description: 'Present on errors.',
  })
  message?: string;
}
