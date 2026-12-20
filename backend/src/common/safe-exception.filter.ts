import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { Request, Response } from 'express';

@Catch()
export class SafeExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(SafeExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();

      if (status >= 500) {
        Sentry.captureException(exception);
      }

      if (typeof body === 'object' && body !== null) {
        response.status(status).json({
          ...body,
          statusCode: status,
          timestamp: new Date().toISOString(),
          path: request?.url ?? '',
        });
        return;
      }

      response.status(status).json({
        statusCode: status,
        message: typeof body === 'string' ? body : exception.message,
        timestamp: new Date().toISOString(),
        path: request?.url ?? '',
      });
      return;
    }

    // Report unexpected / 500 errors to Sentry without leaking internal details to clients
    Sentry.captureException(exception);
    const errorMessage =
      exception instanceof Error ? exception.message : 'Unknown error';
    this.logger.error(
      `Unhandled exception on ${request?.method ?? ''} ${request?.url ?? ''}: ${errorMessage}`,
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      timestamp: new Date().toISOString(),
      path: request?.url ?? '',
    });
  }
}
