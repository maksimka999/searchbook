import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { LogStatsBucket, LogType } from '@task/contracts';
import { IsISO8601, IsOptional } from 'class-validator';

export class LogStatsQueryDto {
  @ApiPropertyOptional({
    description: 'Start of the window (ISO-8601).',
    example: '2026-07-24T00:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description: 'End of the window (ISO-8601).',
    example: '2026-07-24T23:59:59.999Z',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class LogStatsBucketDto implements LogStatsBucket {
  @ApiProperty({ example: 'service-a' })
  service!: string;

  @ApiProperty({ enum: ['api_action', 'error'], example: 'api_action' })
  type!: LogType;

  @ApiProperty({ example: 1523 })
  count!: number;

  @ApiProperty({
    example: 12.4,
    description: 'Mean handler duration in the bucket, milliseconds.',
  })
  avgDurationMs!: number;
}
