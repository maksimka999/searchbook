import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiPaginatedResponse, PaginationQueryDto } from '@task/common';
import type { IngestJob, PaginatedResponse } from '@task/contracts';
import type { ObjectId } from 'mongodb';
import { unlink } from 'node:fs/promises';
import {
  FetchDatasetDto,
  IngestJobDto,
  JobAcceptedDto,
} from './dto/ingest.dto';
import { DatasetFetcherService } from './services/dataset-fetcher.service';
import { IngestProcessorService } from './services/ingest-processor.service';
import { JobsService } from './services/jobs.service';

@ApiTags('ingest')
@Controller('ingest')
@UseGuards(ThrottlerGuard)
export class IngestController {
  private readonly logger = new Logger(IngestController.name);

  constructor(
    private readonly fetcher: DatasetFetcherService,
    private readonly processor: IngestProcessorService,
    private readonly jobs: JobsService,
  ) {}

  @Post('fetch')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @ApiOperation({
    summary: 'Fetch a dataset from Open Library into a file',
    description:
      'Returns 202 immediately and pulls the dataset in the background, streaming records to disk ' +
      'as pages arrive. Poll the returned job for progress.\n\n' +
      'This writes a **file** and nothing else — the assignment asks for the dataset on disk as a ' +
      'distinct step. To get it into MongoDB, `POST /api/ingest/import/{jobId}` with the id this ' +
      'returns, or set `autoImport: true` to have the import job chained automatically once the ' +
      'fetch finishes.',
  })
  @ApiAcceptedResponse({
    type: JobAcceptedDto,
    description: 'Job accepted, work continues in the background',
  })
  @ApiConflictResponse({ description: 'Another ingest job is already running' })
  @ApiTooManyRequestsResponse({ description: 'Rate limit exceeded' })
  async fetchDataset(@Body() dto: FetchDatasetDto): Promise<JobAcceptedDto> {
    await this.jobs.assertIdle();
    const jobId = await this.jobs.start('fetch', { format: dto.format });

    this.fetcher
      .run(jobId, {
        queries: dto.queries,
        format: dto.format,
        targetCount: dto.targetCount,
      })
      .then(() =>
        dto.autoImport ? this.chainImport(jobId.toHexString()) : undefined,
      )
      .catch((error: unknown) =>
        this.logger.error(
          `fetch job ${jobId.toHexString()} escaped its error handling: ${describe(error)}`,
        ),
      );

    return accepted(jobId.toHexString());
  }

  @Post('import/:jobId')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @ApiOperation({
    summary: 'Import a fetched dataset file into MongoDB',
    description:
      'Closes the loop `fetch` opens: reads the file a completed fetch job wrote and streams it ' +
      'into MongoDB through the same parser and batched upsert an upload uses. Re-importing is a ' +
      'no-op thanks to the natural-key upsert, and the file is kept — this is not the upload path, ' +
      'and the dataset on disk is an artefact worth keeping (bounded retention prunes old ones).\n\n' +
      'Takes a **job id**, never a path: the container filesystem is not part of the API surface.',
  })
  @ApiParam({
    name: 'jobId',
    description: 'Id of a completed `fetch` job',
    example: '66a1f2c34d5e6f708192a3b4',
  })
  @ApiAcceptedResponse({
    type: JobAcceptedDto,
    description: 'Import job accepted, parsing continues in the background',
  })
  @ApiBadRequestResponse({
    description: 'The job is not a completed fetch, or recorded no file',
  })
  @ApiNotFoundResponse({ description: 'No job with this id' })
  @ApiGoneResponse({
    description:
      'The job is valid, but its dataset file has been pruned by retention',
  })
  @ApiConflictResponse({ description: 'Another ingest job is already running' })
  async importDataset(
    @Param('jobId') fetchJobId: string,
  ): Promise<JobAcceptedDto> {
    await this.jobs.assertIdle();
    const filePath = await this.jobs.datasetPathOf(fetchJobId);
    const jobId = await this.jobs.start('import', { filePath });

    this.processor
      .run(jobId, filePath, { deleteAfter: false })
      .catch((error: unknown) =>
        this.logger.error(
          `import job ${jobId.toHexString()} escaped its error handling: ${describe(error)}`,
        ),
      );

    return accepted(jobId.toHexString());
  }

  @Post('upload')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Upload a dataset file and import it into MongoDB',
    description:
      'Accepts .ndjson, .jsonl, .json or .xlsx — anything else is rejected by the file filter ' +
      'before a byte is written. The file is streamed to disk by multer, parsed record by record ' +
      'and upserted in batches — memory does not scale with file size. Re-uploading the same file ' +
      'is a no-op thanks to the natural-key upsert.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary', description: 'Dataset file' },
      },
    },
  })
  @ApiAcceptedResponse({
    type: JobAcceptedDto,
    description: 'Job accepted, parsing continues in the background',
  })
  @ApiConflictResponse({ description: 'Another ingest job is already running' })
  @ApiTooManyRequestsResponse({ description: 'Rate limit exceeded' })
  async upload(
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<JobAcceptedDto> {
    if (!file)
      throw new BadRequestException(
        'A file must be provided in the "file" field',
      );

    let jobId: ObjectId;
    try {
      await this.jobs.assertIdle();
      jobId = await this.jobs.start('upload', { filePath: file.path });
    } catch (error) {
      await unlink(file.path).catch(() => undefined);
      throw error;
    }

    this.processor
      .run(jobId, file.path, { deleteAfter: true })
      .catch((error: unknown) =>
        this.logger.error(
          `upload job ${jobId.toHexString()} escaped its error handling: ${describe(error)}`,
        ),
      );

    return accepted(jobId.toHexString());
  }

  @Get('jobs')
  @ApiOperation({
    summary: 'List ingest jobs, newest first',
    description:
      'Keyset-paginated on `_id`, which is monotonic — the page after a given cursor is an ' +
      'indexed range scan, and inserting new jobs between requests never shifts a page.',
  })
  @ApiPaginatedResponse(IngestJobDto)
  list(
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedResponse<IngestJob>> {
    return this.jobs.list(query.limit, query.cursor);
  }

  private async chainImport(fetchJobId: string): Promise<void> {
    const filePath = await this.jobs.datasetPathOf(fetchJobId);
    const jobId = await this.jobs.start('import', { filePath });
    this.logger.log(
      `auto-importing dataset of fetch job ${fetchJobId} as job ${jobId.toHexString()}`,
    );
    await this.processor.run(jobId, filePath, { deleteAfter: false });
  }

  @Get('jobs/:id')
  @ApiOperation({ summary: 'Progress and outcome of a single ingest job' })
  @ApiParam({ name: 'id', example: '66a1f2c34d5e6f708192a3b4' })
  @ApiOkResponse({ type: IngestJobDto })
  @ApiNotFoundResponse({ description: 'No job with this id' })
  findOne(@Param('id') id: string): Promise<IngestJob> {
    return this.jobs.findById(id);
  }
}

function accepted(jobId: string): JobAcceptedDto {
  return { jobId, statusUrl: `/api/ingest/jobs/${jobId}` };
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
