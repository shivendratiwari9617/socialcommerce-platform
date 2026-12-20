import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

/**
 * Global HTTP exception filter — structured JSON error responses.
 * No silent failures: every error is logged with full context.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Internal server error';

    const errorBody =
      typeof message === 'string'
        ? { message }
        : (message as Record<string, any>);

    const responsePayload = {
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: req.url,
      method: req.method,
      requestId: (req as any).requestId,
      ...errorBody,
    };

    if (status >= 500) {
      this.logger.error(
        `${req.method} ${req.url} → ${status}`,
        exception instanceof Error ? exception.stack : String(exception),
        { requestId: (req as any).requestId, body: req.body, params: req.params, query: req.query, userId: (req as any).user?.id },
      );
    } else if (status >= 400) {
      this.logger.warn(`${req.method} ${req.url} → ${status}`, errorBody);
    }

    res.status(status).json(responsePayload);
  }
}
