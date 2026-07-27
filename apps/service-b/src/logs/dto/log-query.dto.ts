import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationQueryDto } from '@task/common';
import type { LogQueryParams, LogType } from '@task/contracts';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class LogQueryDto extends PaginationQueryDto implements LogQueryParams {
  @ApiPropertyOptional({
    description: 'Only logs at or after this instant (ISO-8601).',
    example: '2026-07-24T00:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description: 'Only logs at or before this instant (ISO-8601).',
    example: '2026-07-24T23:59:59.999Z',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({
    enum: ['api_action', 'error'],
    description: 'Filter by event type.',
  })
  @IsOptional()
  @IsIn(['api_action', 'error'])
  type?: LogType;

  @ApiPropertyOptional({
    description: 'Filter by originating service.',
    example: 'service-a',
  })
  @IsOptional()
  @IsString()
  service?: string;

  @ApiPropertyOptional({
    description: 'Filter by HTTP status.',
    example: 404,
    minimum: 100,
    maximum: 599,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(599)
  status?: number;
}
