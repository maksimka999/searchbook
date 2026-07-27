import { CallHandler, Controller, ExecutionContext, Get } from '@nestjs/common';
import type { EventPublisher } from '@task/messaging';
import type { TimeSeriesService } from '@task/redis';
import { EventEmitter } from 'node:events';
import { of, throwError } from 'rxjs';
import { MetricsInterceptor } from './metrics.interceptor';
import { RequestContextService } from './request-context.service';

@Controller('search')
class SearchController {
  @Get()
  search(): string {
    return 'ok';
  }
}

@Controller('health')
class HealthController {
  @Get()
  check(): string {
    return 'ok';
  }
}

class FakeResponse extends EventEmitter {
  statusCode = 200;

  finish(status = this.statusCode): void {
    this.statusCode = status;
    this.emit('finish');
  }
}

function contextFor(
  target: object,
  handler: (...args: never[]) => unknown,
  response: FakeResponse,
): ExecutionContext {
  return {
    getType: () => 'http',
    getClass: () => target,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => ({ method: 'GET' }),
      getResponse: () => response,
    }),
  } as unknown as ExecutionContext;
}

function handlerOf(result: ReturnType<CallHandler['handle']>): CallHandler {
  return { handle: () => result };
}

describe('MetricsInterceptor', () => {
  let timeSeries: { increment: jest.Mock; record: jest.Mock };
  let publisher: { publishApiAction: jest.Mock };
  let context: RequestContextService;
  let interceptor: MetricsInterceptor;
  let response: FakeResponse;

  beforeEach(() => {
    timeSeries = {
      increment: jest.fn().mockResolvedValue(undefined),
      record: jest.fn().mockResolvedValue(undefined),
    };
    publisher = { publishApiAction: jest.fn() };
    context = new RequestContextService();
    response = new FakeResponse();
    interceptor = new MetricsInterceptor(
      { serviceName: 'service-a' },
      context,
      timeSeries as unknown as TimeSeriesService,
      publisher as unknown as EventPublisher,
    );
  });

  it('records a count and a latency sample labelled by route template', () => {
    interceptor
      .intercept(
        contextFor(
          SearchController,
          SearchController.prototype.search,
          response,
        ),
        handlerOf(of('ok')),
      )
      .subscribe();
    response.finish(200);

    expect(timeSeries.increment).toHaveBeenCalledWith({
      kind: 'count',
      service: 'service-a',
      route: '/search',
      method: 'GET',
      status: '200',
    });
    expect(timeSeries.record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'latency', route: '/search' }),
      expect.any(Number),
    );
  });

  it('uses the status that actually went over the wire', () => {
    interceptor
      .intercept(
        contextFor(
          SearchController,
          SearchController.prototype.search,
          response,
        ),
        handlerOf(of('ok')),
      )
      .subscribe();
    response.finish(202);

    expect(timeSeries.increment).toHaveBeenCalledWith(
      expect.objectContaining({ status: '202' }),
    );
    expect(publisher.publishApiAction).toHaveBeenCalledWith(
      expect.objectContaining({ status: 202 }),
    );
  });

  it('publishes one event per request, carrying the correlation id', () => {
    context.run({ requestId: 'req-7' }, () => {
      interceptor
        .intercept(
          contextFor(
            SearchController,
            SearchController.prototype.search,
            response,
          ),
          handlerOf(of('ok')),
        )
        .subscribe();
    });
    response.finish(200);

    expect(publisher.publishApiAction).toHaveBeenCalledTimes(1);
    expect(publisher.publishApiAction).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'req-7',
        service: 'service-a',
        type: 'api_action',
        route: '/search',
        method: 'GET',
        eventId: expect.any(String),
        durationMs: expect.any(Number),
      }),
    );
  });

  it('marks a 4xx/5xx as an error event and attaches the thrown message', () => {
    const failing = handlerOf(throwError(() => new Error('mongo unreachable')));

    interceptor
      .intercept(
        contextFor(
          SearchController,
          SearchController.prototype.search,
          response,
        ),
        failing,
      )
      .subscribe({ error: () => undefined });
    response.finish(500);

    expect(publisher.publishApiAction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'error',
        status: 500,
        message: 'mongo unreachable',
      }),
    );
  });

  it('skips excluded routes entirely', () => {
    interceptor
      .intercept(
        contextFor(
          HealthController,
          HealthController.prototype.check,
          response,
        ),
        handlerOf(of('ok')),
      )
      .subscribe();
    response.finish(200);

    expect(timeSeries.increment).not.toHaveBeenCalled();
    expect(publisher.publishApiAction).not.toHaveBeenCalled();
  });

  it('does not count a request the client aborted before it finished', () => {
    interceptor
      .intercept(
        contextFor(
          SearchController,
          SearchController.prototype.search,
          response,
        ),
        handlerOf(of('ok')),
      )
      .subscribe();

    expect(timeSeries.increment).not.toHaveBeenCalled();
    expect(publisher.publishApiAction).not.toHaveBeenCalled();
  });

  it('works with the telemetry sinks absent', () => {
    const bare = new MetricsInterceptor({ serviceName: 'service-a' }, context);

    expect(() => {
      bare
        .intercept(
          contextFor(
            SearchController,
            SearchController.prototype.search,
            response,
          ),
          handlerOf(of('ok')),
        )
        .subscribe();
      response.finish(200);
    }).not.toThrow();
  });
});
