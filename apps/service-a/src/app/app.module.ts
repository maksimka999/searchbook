import { Module } from '@nestjs/common';
import { IngestModule } from '../ingest/ingest.module';
import { SearchModule } from '../search/search.module';
import { InfrastructureModule } from './infrastructure.module';

@Module({
  imports: [InfrastructureModule, IngestModule, SearchModule],
})
export class AppModule {}
