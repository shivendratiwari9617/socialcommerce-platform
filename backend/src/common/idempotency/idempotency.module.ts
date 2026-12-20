import { Global, Logger, Module, Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { IdempotencyInterceptor } from './idempotency.interceptor';

const RETENTION_HOURS = 24;

@Injectable()
export class IdempotencyJanitor {
  private readonly logger = new Logger(IdempotencyJanitor.name);

  constructor(private readonly dataSource: DataSource) {}

  // Safe to run on every instance: it only deletes rows past their retention
  @Cron(CronExpression.EVERY_HOUR)
  async purgeOld() {
    try {
      await this.dataSource.query(`DELETE FROM idempotency_keys WHERE created_at < now() - ($1 || ' hours')::interval`, [String(RETENTION_HOURS)]);
    } catch (err) {
      this.logger.warn(`Idempotency cleanup failed: ${(err as Error).message}`);
    }
  }
}

@Global()
@Module({
  providers: [IdempotencyInterceptor, IdempotencyJanitor],
  exports: [IdempotencyInterceptor],
})
export class IdempotencyModule {}
