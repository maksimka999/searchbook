import { Metadata } from '@grpc/grpc-js';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import type { Observable } from 'rxjs';
import type { Env } from '../config/env.schema';
import {
  REPORT_GRPC_SERVICE,
  REPORT_PACKAGE,
  type ReportChunk,
  type ReportRequest,
  type ReportServiceClient,
} from './report.grpc';

@Injectable()
export class ReportsService implements OnModuleInit {
  private client!: ReportServiceClient;
  private readonly timeoutMs: number;

  constructor(
    @Inject(REPORT_PACKAGE) private readonly grpc: ClientGrpc,
    config: ConfigService<Env, true>,
  ) {
    this.timeoutMs = config.get('REPORT_GRPC_TIMEOUT_MS', { infer: true });
  }

  onModuleInit(): void {
    this.client =
      this.grpc.getService<ReportServiceClient>(REPORT_GRPC_SERVICE);
  }

  generate(request: ReportRequest): Observable<ReportChunk> {
    const deadline = new Date(Date.now() + this.timeoutMs);
    return this.client.generateReport(request, new Metadata(), { deadline });
  }
}
