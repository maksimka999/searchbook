import { Module } from '@nestjs/common';
import { MongoModule } from '@task/mongo';
import { IngestModule } from '../ingest/ingest.module';
import { SEARCH_INDEXES } from './search-indexes';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  imports: [IngestModule, MongoModule.forFeature(SEARCH_INDEXES)],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
