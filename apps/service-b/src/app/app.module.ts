import { Module } from '@nestjs/common';
import { LogsModule } from '../logs/logs.module';
import { ReportsModule } from '../reports/reports.module';
import { InfrastructureModule } from './infrastructure.module';

@Module({
  imports: [InfrastructureModule, LogsModule, ReportsModule],
})
export class AppModule {}
