import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { Env } from '../config/env.schema';
import {
  REPORT_GRPC_PACKAGE,
  REPORT_PACKAGE,
  REPORT_PROTO_PATH,
} from './report.grpc';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: REPORT_PACKAGE,
        useFactory: (config: ConfigService<Env, true>) => ({
          transport: Transport.GRPC,
          options: {
            url: config.get('REPORT_GRPC_URL', { infer: true }),
            package: REPORT_GRPC_PACKAGE,
            protoPath: REPORT_PROTO_PATH,
            loader: { longs: Number, keepCase: false },
          },
        }),
        inject: [ConfigService],
      },
    ]),
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
