import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
  Optional,
} from '@nestjs/common';
import { EventPublisher, type ApiActionEvent } from '@task/messaging';
import { TimeSeriesService } from '@task/redis';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { Request, Response } from 'express';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import {
  OBSERVABILITY_OPTIONS,
  type ObservabilityModuleOptions,
} from './observability.tokens';
import { RequestContextService } from './request-context.service';
import { routeTemplateOf } from './route-template';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  private readonly excluded: string[];

  constructor(
    @Inject(OBSERVABILITY_OPTIONS)
    private readonly options: ObservabilityModuleOptions,
    private readonly requestContext: RequestContextService,
    @Optional() private readonly timeSeries?: TimeSeriesService,
    @Optional() private readonly publisher?: EventPublisher,
  ) {
    this.excluded = options.excludeRoutes ?? ['/health', '/docs'];
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const route = routeTemplateOf(context);
    if (this.excluded.some((prefix) => route.startsWith(prefix))) {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const requestId = this.requestContext.requestId;
    const method = request.method;
    const startedAt = performance.now();
    let errorMessage: string | undefined;

    response.once('finish', () => {
      const durationMs =
        Math.round((performance.now() - startedAt) * 100) / 100;
      const status = response.statusCode;
      const labels = {
        service: this.options.serviceName,
        route,
        method,
        status: String(status),
      };

      void this.timeSeries?.increment({ kind: 'count', ...labels });
      void this.timeSeries?.record({ kind: 'latency', ...labels }, durationMs);

      const event: ApiActionEvent = {
        eventId: randomUUID(),
        requestId,
        service: this.options.serviceName,
        type: status >= 400 ? 'error' : 'api_action',
        route,
        method,
        status,
        durationMs,
        ts: Date.now(),
        ...(errorMessage ? { message: errorMessage } : {}),
      };

      this.publisher?.publishApiAction(event);
    });

    return next.handle().pipe(
      tap({
        error: (error: unknown) => {
          errorMessage = error instanceof Error ? error.message : String(error);
        },
      }),
    );
  }
}
