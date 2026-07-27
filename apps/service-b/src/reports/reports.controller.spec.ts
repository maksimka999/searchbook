import { status as GrpcStatus } from '@grpc/grpc-js';
import { HttpStatus, Logger } from '@nestjs/common';
import { RequestContextService } from '@task/observability';
import { EventEmitter } from 'node:events';
import { Observable, Subject, of, throwError } from 'rxjs';
import type { Response } from 'express';
import { DEFAULT_BUCKET_MS, DEFAULT_WINDOW_MS } from './dto/report-query.dto';
import { ReportsController } from './reports.controller';
import type { ReportsService } from './reports.service';

class FakeResponse extends EventEmitter {
  statusCode = 0;
  headers: Record<string, string> = {};
  chunks: Buffer[] = [];
  body: unknown;
  ended = false;
  destroyedWith: Error | undefined;

  status(code: number): this {
    this.statusCode = code;
    return this;
  }
  setHeader(name: string, value: string): this {
    this.headers[name] = value;
    return this;
  }
  write(chunk: Buffer): boolean {
    this.chunks.push(chunk);
    return true;
  }
  json(body: unknown): this {
    this.body = body;
    return this;
  }
  end(): this {
    this.ended = true;
    return this;
  }
  destroy(error?: Error): this {
    this.destroyedWith = error;
    return this;
  }
}

function harness(stream: Observable<{ data: Buffer }>) {
  const generate = jest.fn().mockReturnValue(stream);
  const controller = new ReportsController(
    { generate } as unknown as ReportsService,
    new RequestContextService(),
  );
  return { controller, generate, res: new FakeResponse() };
}

function asResponse(res: FakeResponse): Response {
  return res as unknown as Response;
}

describe('ReportsController.getPdf', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('defaults to the last 24 hours at 1h resolution', () => {
    const { controller, generate, res } = harness(
      of({ data: Buffer.from('%PDF') }),
    );
    const before = Date.now();

    controller.getPdf({}, asResponse(res));

    const [request] = generate.mock.calls[0];
    expect(request.toMs).toBeGreaterThanOrEqual(before);
    expect(request.toMs - request.fromMs).toBe(DEFAULT_WINDOW_MS);
    expect(request.bucketMs).toBe(DEFAULT_BUCKET_MS);
    expect(request.services).toEqual([]);
  });

  it('resolves the ISO window to the epoch milliseconds the gRPC contract expects', () => {
    const { controller, generate, res } = harness(
      of({ data: Buffer.from('%PDF') }),
    );

    controller.getPdf(
      {
        from: '2026-07-24T00:00:00.000Z',
        to: '2026-07-25T00:00:00.000Z',
        services: ['service-a'],
        bucketMs: 60_000,
      },
      asResponse(res),
    );

    expect(generate).toHaveBeenCalledWith({
      fromMs: Date.parse('2026-07-24T00:00:00.000Z'),
      toMs: Date.parse('2026-07-25T00:00:00.000Z'),
      services: ['service-a'],
      bucketMs: 60_000,
    });
  });

  it('rejects an inverted window before opening the stream', () => {
    const { controller, generate, res } = harness(
      of({ data: Buffer.from('%PDF') }),
    );

    expect(() =>
      controller.getPdf(
        { from: '2026-07-25T00:00:00.000Z', to: '2026-07-24T00:00:00.000Z' },
        asResponse(res),
      ),
    ).toThrow('`from` must be earlier than `to`');
    expect(generate).not.toHaveBeenCalled();
  });

  it('sets PDF headers once and streams every chunk through', () => {
    const chunks = of(
      { data: Buffer.from('%PDF-1.7') },
      { data: Buffer.from('trailer') },
    );
    const { controller, res } = harness(chunks);

    controller.getPdf({ from: '2026-07-24T00:00:00.000Z' }, asResponse(res));

    expect(res.statusCode).toBe(HttpStatus.OK);
    expect(res.headers['Content-Type']).toBe('application/pdf');
    expect(res.headers['Content-Disposition']).toContain(
      'telemetry-2026-07-24.pdf',
    );
    expect(Buffer.concat(res.chunks).toString()).toBe('%PDF-1.7trailer');
    expect(res.ended).toBe(true);
  });

  it.each([
    ['UNAVAILABLE', GrpcStatus.UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE],
    ['INVALID_ARGUMENT', GrpcStatus.INVALID_ARGUMENT, HttpStatus.BAD_REQUEST],
    [
      'DEADLINE_EXCEEDED',
      GrpcStatus.DEADLINE_EXCEEDED,
      HttpStatus.GATEWAY_TIMEOUT,
    ],
    ['an unmapped code', GrpcStatus.INTERNAL, HttpStatus.BAD_GATEWAY],
  ])('maps gRPC %s to HTTP %s', (_case, code, expected) => {
    const { controller, res } = harness(
      throwError(() => ({ code, details: 'upstream said so' })),
    );

    controller.getPdf({}, asResponse(res));

    expect(res.statusCode).toBe(expected);
    expect(res.body).toMatchObject({
      statusCode: expected,
      requestId: 'unknown',
      timestamp: expect.any(String),
    });
  });

  it('keeps the report service down from taking the rest of service B with it', () => {
    const { controller, res } = harness(
      throwError(() => ({
        code: GrpcStatus.UNAVAILABLE,
        details: 'no connection',
      })),
    );

    expect(() => controller.getPdf({}, asResponse(res))).not.toThrow();
    expect(res.body).toMatchObject({
      message: 'Report service is unavailable',
    });
  });

  it('surfaces the upstream detail for a rejected argument', () => {
    const { controller, res } = harness(
      throwError(() => ({
        code: GrpcStatus.INVALID_ARGUMENT,
        details: 'bucket too small',
      })),
    );

    controller.getPdf({}, asResponse(res));

    expect(res.body).toMatchObject({ message: 'bucket too small' });
  });

  it('destroys the response when the stream fails mid-flight', () => {
    const stream = new Subject<{ data: Buffer }>();
    const { controller, res } = harness(stream);

    controller.getPdf({}, asResponse(res));
    stream.next({ data: Buffer.from('%PDF') });
    stream.error({ code: GrpcStatus.INTERNAL, message: 'renderer died' });

    expect(res.statusCode).toBe(HttpStatus.OK);
    expect(res.destroyedWith).toBeInstanceOf(Error);
    expect(res.ended).toBe(false);
  });

  it('answers 204 rather than a zero-byte PDF when there is nothing to stream', () => {
    const { controller, res } = harness(of());

    controller.getPdf({}, asResponse(res));

    expect(res.statusCode).toBe(HttpStatus.NO_CONTENT);
    expect(res.chunks).toHaveLength(0);
  });

  it('cancels the gRPC call when the client hangs up', () => {
    let cancelled = false;
    const stream = new Observable<{ data: Buffer }>(() => {
      return () => {
        cancelled = true;
      };
    });
    const { controller, res } = harness(stream);

    controller.getPdf({}, asResponse(res));
    res.emit('close');

    expect(cancelled).toBe(true);
  });
});
