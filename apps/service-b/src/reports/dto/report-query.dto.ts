import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsISO8601,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

const SERVICE_NAME = /^[A-Za-z0-9_.-]+$/;

export const DEFAULT_BUCKET_MS = 60 * 60 * 1000;

export const DEFAULT_WINDOW_MS = 24 * 60 * 60 * 1000;

export class ReportQueryDto {
  @ApiPropertyOptional({
    description: 'Window start (ISO-8601). Defaults to 24h before `to`.',
    example: '2026-07-24T00:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description: 'Window end (ISO-8601). Defaults to now.',
    example: '2026-07-24T23:59:59.999Z',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({
    description:
      'Restrict to these services (repeat or comma-separate). Empty = all.',
    example: 'service-a,service-b',
    type: [String],
  })
  @IsOptional()
  @Transform(({ value }) => normalizeServices(value))
  @IsArray()
  @Matches(SERVICE_NAME, {
    each: true,
    message:
      'service names may contain only letters, digits, dot, dash and underscore',
  })
  services?: string[];

  @ApiPropertyOptional({
    description:
      'Aggregation bucket width in milliseconds. Default 3600000 (1h).',
    example: 3600000,
    minimum: 1000,
    maximum: DEFAULT_WINDOW_MS * 31,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1000)
  @Max(DEFAULT_WINDOW_MS * 31)
  bucketMs?: number;
}

function normalizeServices(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : String(value ?? '').split(',');
  return raw
    .map((entry) => String(entry).trim())
    .filter((entry) => entry.length > 0);
}
