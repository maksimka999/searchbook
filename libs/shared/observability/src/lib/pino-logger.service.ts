import { Inject, Injectable, type LoggerService } from '@nestjs/common';
import pino, { type Logger as PinoLogger } from 'pino';
import {
  OBSERVABILITY_OPTIONS,
  type ObservabilityModuleOptions,
} from './observability.tokens';
import { RequestContextService } from './request-context.service';

@Injectable()
export class PinoLoggerService implements LoggerService {
  private readonly logger: PinoLogger;

  constructor(
    @Inject(OBSERVABILITY_OPTIONS) options: ObservabilityModuleOptions,
    private readonly requestContext: RequestContextService,
  ) {
    this.logger = pino({
      level: options.logLevel ?? 'info',
      base: { service: options.serviceName },
      timestamp: pino.stdTimeFunctions.isoTime,
    });
  }

  log(message: unknown, ...params: unknown[]): void {
    this.logger.info(this.bindings(params), stringify(message));
  }

  error(message: unknown, ...params: unknown[]): void {
    this.logger.error(this.bindings(params, true), stringify(message));
  }

  warn(message: unknown, ...params: unknown[]): void {
    this.logger.warn(this.bindings(params), stringify(message));
  }

  debug(message: unknown, ...params: unknown[]): void {
    this.logger.debug(this.bindings(params), stringify(message));
  }

  verbose(message: unknown, ...params: unknown[]): void {
    this.logger.trace(this.bindings(params), stringify(message));
  }

  private bindings(
    params: unknown[],
    hasStack = false,
  ): Record<string, unknown> {
    const bindings: Record<string, unknown> = {
      requestId: this.requestContext.requestId,
    };

    if (hasStack) {
      const [stack, context] = params;
      if (typeof stack === 'string') bindings['stack'] = stack;
      if (typeof context === 'string') bindings['context'] = context;
      return bindings;
    }

    const context = params.at(-1);
    if (typeof context === 'string') bindings['context'] = context;

    return bindings;
  }
}

function stringify(message: unknown): string {
  if (typeof message === 'string') return message;
  if (message instanceof Error) return message.message;
  return JSON.stringify(message);
}
