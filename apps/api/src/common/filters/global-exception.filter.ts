import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ApiErrorDetail, ApiErrorResponse } from '@lft-strava/shared';
import { REQUEST_ID_HEADER } from '../middleware/request-id.middleware';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const requestIdHeader = request.headers[REQUEST_ID_HEADER];
    const requestId = typeof requestIdHeader === 'string' ? requestIdHeader : 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred.';
    let details: ApiErrorDetail[] | undefined;
    let data: Record<string, unknown> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = HttpStatus[status] ?? 'HTTP_ERROR';
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const body = exceptionResponse as Record<string, unknown>;
        if (typeof body.error === 'string') {
          code = body.error.toUpperCase().replaceAll(/\s+/g, '_');
        }
        if (Array.isArray(body.message)) {
          message = 'Request validation failed.';
          details = body.message.map((item) => ({ issue: String(item) }));
        } else if (typeof body.message === 'string') {
          message = body.message;
        }
        if (
          typeof body.data === 'object' &&
          body.data !== null &&
          !Array.isArray(body.data)
        ) {
          data = body.data as Record<string, unknown>;
        }
      }
    }

    const payload: ApiErrorResponse = {
      error: {
        code,
        message,
        ...(details ? { details } : {}),
        ...(data ? { data } : {}),
        requestId,
        timestamp: new Date().toISOString(),
      },
    };

    response.status(status).json(payload);
  }
}
