import { status as GrpcStatus } from '@grpc/grpc-js';
import {
  BadRequestException,
  Controller,
  Get,
  HttpStatus,
  Logger,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { RequestContextService } from '@task/observability';
import type { Response } from 'express';
import type { Subscription } from 'rxjs';
import {
  DEFAULT_BUCKET_MS,
  DEFAULT_WINDOW_MS,
  ReportQueryDto,
} from './dto/report-query.dto';
import { ReportsService } from './reports.service';

interface GrpcError {
  code?: number;
  details?: string;
  message?: string;
}

@ApiTags('reports')
@Controller('reports')
@UseGuards(ThrottlerGuard)
@Throttle({ default: { ttl: 60_000, limit: 10 } })
export class ReportsController {
  private readonly logger = new Logger(ReportsController.name);

  constructor(
    private readonly reports: ReportsService,
    private readonly requestContext: RequestContextService,
  ) {}

  @Get('pdf')
  @ApiOperation({
    summary: 'Stream a PDF telemetry report',
    description:
      'Proxies the Go report service over gRPC and streams the rendered PDF straight to the ' +
      'client — the document is never buffered whole on either side. The report covers RPS, ' +
      'status-class composition and latency, plus a per-route summary table.\n\n' +
      'All parameters are optional: with none, the last 24h at 1h resolution is reported. ' +
      'If the report service is down the endpoint answers 503 and the rest of service B keeps working.',
  })
  @ApiQuery({
    name: 'from',
    required: false,
    description: 'Window start (ISO-8601).',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    description: 'Window end (ISO-8601).',
  })
  @ApiQuery({
    name: 'services',
    required: false,
    description: 'Comma-separated service filter.',
  })
  @ApiQuery({
    name: 'bucketMs',
    required: false,
    description: 'Aggregation bucket width (ms).',
  })
  @ApiProduces('application/pdf')
  @ApiResponse({ status: 200, description: 'The PDF report (binary stream).' })
  @ApiResponse({
    status: 400,
    description: 'Invalid window or query parameters.',
  })
  @ApiResponse({ status: 503, description: 'Report service unavailable.' })
  @ApiTooManyRequestsResponse({ description: 'Rate limit exceeded' })
  getPdf(@Query() query: ReportQueryDto, @Res() res: Response): void {
    const toMs = query.to ? Date.parse(query.to) : Date.now();
    const fromMs = query.from
      ? Date.parse(query.from)
      : toMs - DEFAULT_WINDOW_MS;
    const bucketMs = query.bucketMs ?? DEFAULT_BUCKET_MS;
    const services = query.services ?? [];

    if (fromMs >= toMs) {
      throw new BadRequestException('`from` must be earlier than `to`');
    }

    let headersSent = false;
    const filename = `telemetry-${new Date(fromMs).toISOString().slice(0, 10)}.pdf`;

    const subscription: Subscription = this.reports
      .generate({ fromMs, toMs, services, bucketMs })
      .subscribe({
        next: (chunk) => {
          if (!headersSent) {
            headersSent = true;
            res.status(HttpStatus.OK);
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader(
              'Content-Disposition',
              `attachment; filename="${filename}"`,
            );
          }
          res.write(chunk.data);
        },
        error: (error: GrpcError) => {
          if (headersSent) {
            this.logger.error(
              `report stream failed mid-flight: ${error.details ?? error.message}`,
            );
            res.destroy(
              error instanceof Error
                ? error
                : new Error(error.message ?? 'stream error'),
            );
            return;
          }
          this.sendError(res, error);
        },
        complete: () => {
          if (!headersSent) {
            res.status(HttpStatus.NO_CONTENT).end();
            return;
          }
          res.end();
        },
      });

    res.on('close', () => subscription.unsubscribe());
  }

  private sendError(res: Response, error: GrpcError): void {
    const [statusCode, message] = this.mapGrpcError(error);
    if (statusCode >= 500) {
      this.logger.error(
        `report generation failed (grpc ${error.code}): ${error.details ?? error.message}`,
      );
    } else {
      this.logger.warn(
        `report request rejected (grpc ${error.code}): ${error.details ?? error.message}`,
      );
    }
    res.status(statusCode).json({
      statusCode,
      message,
      requestId: this.requestContext.requestId,
      timestamp: new Date().toISOString(),
    });
  }

  private mapGrpcError(error: GrpcError): [number, string] {
    switch (error.code) {
      case GrpcStatus.UNAVAILABLE:
        return [
          HttpStatus.SERVICE_UNAVAILABLE,
          'Report service is unavailable',
        ];
      case GrpcStatus.INVALID_ARGUMENT:
        return [
          HttpStatus.BAD_REQUEST,
          error.details || 'Invalid report parameters',
        ];
      case GrpcStatus.DEADLINE_EXCEEDED:
        return [HttpStatus.GATEWAY_TIMEOUT, 'Report generation timed out'];
      default:
        return [HttpStatus.BAD_GATEWAY, 'Report service error'];
    }
  }
}
