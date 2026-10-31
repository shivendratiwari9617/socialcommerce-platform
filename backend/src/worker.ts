/**
 * Background job worker — runs as a separate process.
 * Processes BullMQ jobs: feed distribution, story expiry triggers, notifications.
 *
 * Start: docker compose exec worker npm run worker
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger } from '@nestjs/common';

async function bootstrapWorker() {
  const logger = new Logger('Worker');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  await app.init();
  logger.log('Worker is running — processing queued jobs');
}

bootstrapWorker().catch((err) => {
  console.error('Worker startup error:', err);
  process.exit(1);
});
