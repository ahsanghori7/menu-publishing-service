import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('ApiErrorFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (isApiErrorBody(body)) {
        response.status(status).json(body);
        return;
      }
      response.status(status).json(mapFrameworkError(status, body));
      return;
    }

    if (isMalformedJsonError(exception)) {
      response.status(HttpStatus.BAD_REQUEST).json({
        error: 'VALIDATION_FAILED',
        message: 'Request body is not valid JSON',
      });
      return;
    }

    this.logger.error('Unexpected error', exception instanceof Error ? exception.stack : String(exception));
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
  }
}

function isApiErrorBody(body: unknown): body is { error: string; message: string } {
  if (typeof body !== 'object' || body === null) {
    return false;
  }
  const candidate = body as { error?: unknown; message?: unknown; statusCode?: unknown };
  return (
    typeof candidate.error === 'string' &&
    typeof candidate.message === 'string' &&
    candidate.statusCode === undefined &&
    /^[A-Z][A-Z0-9_]*$/.test(candidate.error)
  );
}

function mapFrameworkError(status: number, body: unknown): { error: string; message: string } {
  const message =
    typeof body === 'object' && body !== null && 'message' in body
      ? String((body as { message: unknown }).message)
      : String(body);
  switch (status) {
    case HttpStatus.NOT_FOUND:
      return { error: 'NOT_FOUND', message: 'Route not found' };
    case HttpStatus.BAD_REQUEST:
      return { error: 'VALIDATION_FAILED', message };
    case HttpStatus.METHOD_NOT_ALLOWED:
      return { error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed for this route' };
    default:
      return { error: 'HTTP_ERROR', message };
  }
}

function isMalformedJsonError(exception: unknown): boolean {
  return (
    exception instanceof SyntaxError &&
    (exception as { type?: unknown; status?: unknown }).type === 'entity.parse.failed'
  );
}
