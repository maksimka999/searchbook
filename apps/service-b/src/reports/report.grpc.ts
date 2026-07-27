import type { Metadata } from '@grpc/grpc-js';
import { join } from 'node:path';
import type { Observable } from 'rxjs';

export const REPORT_PACKAGE = 'REPORT_PACKAGE';

export const REPORT_GRPC_PACKAGE = 'report.v1';

export const REPORT_GRPC_SERVICE = 'ReportService';

export const REPORT_PROTO_PATH = join(process.cwd(), 'proto', 'report.proto');

export interface ReportRequest {
  fromMs: number;
  toMs: number;
  services: string[];
  bucketMs: number;
}

export interface ReportChunk {
  data: Buffer;
}

export interface GrpcCallOptions {
  deadline?: number | Date;
}

export interface ReportServiceClient {
  generateReport(
    request: ReportRequest,
    metadata?: Metadata,
    options?: GrpcCallOptions,
  ): Observable<ReportChunk>;
}
