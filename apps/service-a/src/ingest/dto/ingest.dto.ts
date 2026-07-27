import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  DatasetFormat,
  IngestJob,
  IngestJobProgress,
  IngestJobStatus,
  IngestJobType,
} from '@task/contracts';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export const DEFAULT_FETCH_QUERIES = [
  'fiction',
  'history',
  'science',
  'love',
  'war',
];

export class FetchDatasetDto {
  @ApiPropertyOptional({
    description:
      'Search terms to pull. Volume comes from several broad queries rather than deep paging, ' +
      'which the upstream handles poorly.',
    type: [String],
    default: DEFAULT_FETCH_QUERIES,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  queries: string[] = DEFAULT_FETCH_QUERIES;

  @ApiPropertyOptional({
    description: 'On-disk format of the produced dataset file.',
    enum: ['ndjson', 'xlsx'],
    default: 'ndjson',
  })
  @IsOptional()
  @IsIn(['ndjson', 'xlsx'])
  format: DatasetFormat = 'ndjson';

  @ApiPropertyOptional({
    description: 'Stop once this many unique records have been written.',
    minimum: 100,
    maximum: 200_000,
    default: 40_000,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(200_000)
  targetCount = 40_000;

  @ApiPropertyOptional({
    description:
      'Chain an import job as soon as the fetch finishes, so one call goes from the public API all ' +
      'the way to MongoDB. Off by default: fetching to a file and importing it are two separate ' +
      'deliverables, and keeping them separate is what lets the file be inspected or re-imported.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  autoImport = false;
}

export class JobAcceptedDto {
  @ApiProperty({ example: '66a1f2c34d5e6f708192a3b4' })
  jobId!: string;

  @ApiProperty({
    example: '/api/ingest/jobs/66a1f2c34d5e6f708192a3b4',
    description: 'Poll this for progress; the work runs in the background.',
  })
  statusUrl!: string;
}

export class IngestJobProgressDto implements IngestJobProgress {
  @ApiPropertyOptional({
    example: 120,
    description: '`fetch`: pages pulled from the source API.',
  })
  pagesFetched?: number;

  @ApiPropertyOptional({
    example: 40000,
    description: '`fetch`: records written to the dataset file.',
  })
  recordsWritten?: number;

  @ApiPropertyOptional({
    example: 40000,
    description: '`import`/`upload`: records read from the file.',
  })
  processed?: number;

  @ApiPropertyOptional({
    example: 39_800,
    description: 'Documents newly inserted.',
  })
  inserted?: number;

  @ApiPropertyOptional({
    example: 187,
    description: 'Existing documents whose fields actually changed.',
  })
  updated?: number;

  @ApiPropertyOptional({
    example: 0,
    description:
      'Matched but byte-for-byte identical — what a re-import of unchanged data reports. Not a failure.',
  })
  unchanged?: number;

  @ApiPropertyOptional({
    example: 13,
    description: 'Rejected by validation or by MongoDB; see dead letters.',
  })
  failed?: number;
}

export class IngestJobDto implements IngestJob {
  @ApiProperty({ example: '66a1f2c34d5e6f708192a3b4' }) id!: string;
  @ApiProperty({ enum: ['fetch', 'upload', 'import'] }) type!: IngestJobType;
  @ApiProperty({ enum: ['running', 'done', 'failed'] })
  status!: IngestJobStatus;
  @ApiProperty({ type: IngestJobProgressDto }) progress!: IngestJobProgressDto;
  @ApiPropertyOptional({ example: 'dataset-66a1….ndjson' }) filePath?: string;
  @ApiPropertyOptional({ enum: ['ndjson', 'xlsx'] }) format?: DatasetFormat;
  @ApiPropertyOptional({ example: 'interrupted by service restart' })
  error?: string;
  @ApiProperty({ example: '2026-07-24T09:15:00.000Z' }) startedAt!: Date;
  @ApiPropertyOptional({ example: '2026-07-24T09:19:42.000Z' })
  finishedAt?: Date;
}
