import {
  CallHandler, ConflictException, ExecutionContext, Injectable, BadRequestException,
  UnprocessableEntityException, NestInterceptor, Logger,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { instanceToPlain } from 'class-transformer';
import { createHash } from 'crypto';
import { Observable, from, of, throwError } from 'rxjs';
import { catchError, mergeMap } from 'rxjs/operators';

const KEY_FORMAT = /^[A-Za-z0-9_.:-]{8,80}$/;

/**
 * Makes a POST safe to retry. With an `Idempotency-Key` header the first call runs normally and its result is saved;
 * a retry with the same key gets that saved result back instead of running again. Without the header nothing changes.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);

  constructor(private readonly dataSource: DataSource) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    const key = req.headers['idempotency-key'];
    if (key === undefined) return next.handle();
    if (typeof key !== 'string' || !KEY_FORMAT.test(key)) {
      throw new BadRequestException('Idempotency-Key must be 8 to 80 characters: letters, digits, _ . : -');
    }
    const userId = req.user?.id;
    if (!userId) return next.handle();

    const endpoint = `${req.method} ${req.route?.path ?? req.path}`.slice(0, 120);
    const requestHash = createHash('sha256').update(JSON.stringify(req.body ?? {})).digest('hex');

    const claimed = await this.dataSource.query(
      `INSERT INTO idempotency_keys (id, user_id, endpoint, key, request_hash, state, created_by, version)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4, 'processing', $1, 1) ON CONFLICT DO NOTHING RETURNING id`,
      [userId, endpoint, key, requestHash],
    );

    if (!claimed.length) {
      const [existing] = await this.dataSource.query(
        `SELECT request_hash, state, response_status, response_body FROM idempotency_keys WHERE user_id = $1 AND endpoint = $2 AND key = $3`,
        [userId, endpoint, key],
      );
      if (!existing) throw new ConflictException('Please retry');
      if (existing.request_hash !== requestHash) {
        throw new UnprocessableEntityException('This Idempotency-Key was already used with a different request');
      }
      if (existing.state !== 'done') throw new ConflictException('A request with this Idempotency-Key is still being processed');
      res.setHeader('Idempotent-Replayed', 'true');
      res.status(existing.response_status ?? 201);
      return of(existing.response_body);
    }

    return next.handle().pipe(
      mergeMap((body) => from(
        this.dataSource.query(
          `UPDATE idempotency_keys SET state = 'done', response_status = $4, response_body = $5::jsonb, updated_at = now()
            WHERE user_id = $1 AND endpoint = $2 AND key = $3`,
          [userId, endpoint, key, res.statusCode, JSON.stringify(instanceToPlain(body) ?? null)],
        ).then(() => body),
      )),
      // A failed attempt must not block the retry
      catchError((err) => from(
        this.dataSource.query(`DELETE FROM idempotency_keys WHERE user_id = $1 AND endpoint = $2 AND key = $3`, [userId, endpoint, key])
          .catch((e) => this.logger.warn(`Could not release idempotency key: ${e.message}`)),
      ).pipe(mergeMap(() => throwError(() => err)))),
    );
  }
}
