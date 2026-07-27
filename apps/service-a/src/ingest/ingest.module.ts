import { BadRequestException, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { MongoModule } from '@task/mongo';
import { diskStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { Env } from '../config/env.schema';
import { INGEST_INDEXES } from './collections';
import { IngestController } from './ingest.controller';
import { ParserRegistry } from './parsers/parser.registry';
import { ParsersModule } from './parsers/parsers.module';
import { BooksRepository } from './repositories/books.repository';
import { DeadLettersRepository } from './repositories/dead-letters.repository';
import { JobsRepository } from './repositories/jobs.repository';
import { DatasetFetcherService } from './services/dataset-fetcher.service';
import { IngestProcessorService } from './services/ingest-processor.service';
import { JobsService } from './services/jobs.service';
import { OpenLibraryClient } from './services/open-library.client';
import { SearchTermsBackfillService } from './services/search-terms-backfill.service';

const MB = 1024 * 1024;

@Module({
  imports: [
    MongoModule.forFeature(INGEST_INDEXES),
    ParsersModule,
    MulterModule.registerAsync({
      imports: [ParsersModule],
      useFactory: (
        config: ConfigService<Env, true>,
        parsers: ParserRegistry,
      ) => {
        const uploadDir = join(
          config.get('INGEST_DATA_DIR', { infer: true }),
          'uploads',
        );
        mkdirSync(uploadDir, { recursive: true });

        return {
          storage: diskStorage({
            destination: uploadDir,
            filename: (_req, file, done) =>
              done(
                null,
                `${randomUUID()}${extname(file.originalname).toLowerCase()}`,
              ),
          }),
          limits: {
            fileSize: config.get('INGEST_MAX_UPLOAD_MB', { infer: true }) * MB,
            files: 1,
          },
          fileFilter: (_req, file, done) =>
            parsers.isSupported(file.originalname)
              ? done(null, true)
              : done(
                  new BadRequestException(
                    `Unsupported file type. Expected one of: ${parsers.supportedExtensions.join(', ')}`,
                  ),
                  false,
                ),
        };
      },
      inject: [ConfigService, ParserRegistry],
    }),
  ],
  controllers: [IngestController],
  providers: [
    OpenLibraryClient,
    DatasetFetcherService,
    IngestProcessorService,
    SearchTermsBackfillService,
    JobsService,
    BooksRepository,
    JobsRepository,
    DeadLettersRepository,
  ],
  exports: [BooksRepository],
})
export class IngestModule {}
