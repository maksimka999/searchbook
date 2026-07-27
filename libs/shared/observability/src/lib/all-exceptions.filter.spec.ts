import {
  ArgumentsHost,
  BadRequestException,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { RequestContextService } from './request-context.service';

interface Captured {
  status: number;
  body: Record<string, unknown>;
}

function httpHost(
  captured: Captured,
  type: 'http' | 'rpc' = 'http',
): ArgumentsHost {
  const response = {
    status: (code: number) => {
      captured.status = code;
      return response;
    },
    json: (body: Record<string, unknown>) => {
      captured.body = body;
    },
  };

  return {
    getType: () => type,
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => ({ method: 'GET', originalUrl: '/api/search?q=x' }),
    }),
  } as unknown as ArgumentsHost;
}

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;
  let context: RequestContextService;
  let captured: Captured;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    context = new RequestContextService();
    filter = new AllExceptionsFilter(context);
    captured = { status: 0, body: {} };
  });

  afterEach(() => jest.restoreAllMocks());

  it('renders an HttpException as the unified envelope', () => {
    filter.catch(
      new BadRequestException('Malformed pagination cursor'),
      httpHost(captured),
    );

    expect(captured.status).toBe(HttpStatus.BAD_REQUEST);
    expect(captured.body).toEqual({
      statusCode: 400,
      message: 'Malformed pagination cursor',
      requestId: 'unknown',
      timestamp: expect.any(String),
      path: '/api/search?q=x',
    });
  });

  it('carries the correlation id from the request context', () => {
    context.run({ requestId: 'req-42' }, () =>
      filter.catch(new NotFoundException('nope'), httpHost(captured)),
    );

    expect(captured.body['requestId']).toBe('req-42');
  });

  it('flattens the array of messages a ValidationPipe produces', () => {
    const exception = new BadRequestException({
      statusCode: 400,
      message: [
        'limit must be an integer',
        'q must be longer than 2 characters',
      ],
      error: 'Bad Request',
    });

    filter.catch(exception, httpHost(captured));

    expect(captured.body['message']).toBe(
      'limit must be an integer; q must be longer than 2 characters',
    );
  });

  it('never leaks an internal error message on a 500', () => {
    filter.catch(
      new Error('connection string user:password@host'),
      httpHost(captured),
    );

    expect(captured.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(captured.body['message']).toBe('Internal server error');
  });

  it('logs at error level only for 5xx, so 404s stay out of the error stream', () => {
    filter.catch(new NotFoundException('nope'), httpHost(captured));
    expect(Logger.prototype.error).not.toHaveBeenCalled();
    expect(Logger.prototype.warn).toHaveBeenCalled();

    filter.catch(new Error('boom'), httpHost(captured));
    expect(Logger.prototype.error).toHaveBeenCalled();
  });

  it('keeps a string HttpException payload as the message', () => {
    filter.catch(
      new HttpException('teapot', HttpStatus.I_AM_A_TEAPOT),
      httpHost(captured),
    );

    expect(captured.status).toBe(418);
    expect(captured.body['message']).toBe('teapot');
  });

  it('rethrows on a non-HTTP host instead of writing an HTTP response', () => {
    const rpcError = new Error('event handler blew up');

    expect(() => filter.catch(rpcError, httpHost(captured, 'rpc'))).toThrow(
      rpcError,
    );
  });
});
