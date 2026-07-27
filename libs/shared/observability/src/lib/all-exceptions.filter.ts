import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ExceptionFilter } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { RequestContextService } from './request-context.service';

export class ErrorResponseDto {
  @ApiProperty({ example: 400 })
  statusCode!: number;

  @ApiProperty({ example: 'Malformed pagination cursor' })
  message!: string;

  @ApiProperty({ example: '9b1f2c34-5d6e-4f70-8a91-2b3c4d5e6f70' })
  requestId!: string;

  @ApiProperty({ example: '2026-07-24T09:15:00.000Z' })
  timestamp!: string;

  @ApiProperty({ example: '/api/search' })
  path!: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly requestContext: RequestContextService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') throw exception;

    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const body: ErrorResponseDto = {
      statusCode: status,
      message: messageOf(exception, status),
      requestId: this.requestContext.requestId,
      timestamp: new Date().toISOString(),
      path: request.originalUrl,
    };

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `${request.method} ${request.originalUrl} → ${status}: ${body.message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else {
      this.logger.warn(
        `${request.method} ${request.originalUrl} → ${status}: ${body.message}`,
      );
    }

    response.status(status).json(body);
  }
}

function messageOf(exception: unknown, status: number): string {
  if (exception instanceof HttpException) {
    const payload = exception.getResponse();
    if (typeof payload === 'string') return payload;

    const message = (payload as { message?: string | string[] }).message;
    if (Array.isArray(message)) return message.join('; ');
    if (typeof message === 'string') return message;

    return exception.message;
  }

  return status >= 500 ? 'Internal server error' : String(exception);
}
