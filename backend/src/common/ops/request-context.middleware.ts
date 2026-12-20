import { randomUUID } from 'crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { MetricsService } from './metrics.service';

const logger = new Logger('Http');
const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;

// Gives every request an id (kept if the caller or nginx sent a sane one), returns it in X-Request-Id,
// and records one log line and one metric sample when the response finishes.
export function requestContext(metrics: MetricsService) {
  return (req: Request, res: Response, next: NextFunction) => {
    const incoming = req.headers['x-request-id'];
    const requestId = typeof incoming === 'string' && SAFE_ID.test(incoming) ? incoming : randomUUID();
    (req as any).requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const seconds = Number(process.hrtime.bigint() - started) / 1e9;
      const route = req.route?.path ? String(req.route.path) : 'unmatched';
      metrics.observe(req.method, route, res.statusCode, seconds);
      if (req.originalUrl.startsWith('/health')) return;
      logger.log(`${req.method} ${route} ${res.statusCode} ${Math.round(seconds * 1000)}ms`, {
        requestId, userId: (req as any).user?.id,
      });
    });
    next();
  };
}
