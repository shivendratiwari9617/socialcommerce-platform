import 'reflect-metadata';
import { NestFactory, Reflector } from '@nestjs/core';
import { ClassSerializerInterceptor, ValidationPipe, VersioningType } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { WinstonModule } from 'nest-winston';
import * as winston from 'winston';
import { join } from 'path';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { MetricsService } from './common/ops/metrics.service';
import { requestContext } from './common/ops/request-context.middleware';

async function bootstrap() {
  const logger = WinstonModule.createLogger({
    transports: [
      new winston.transports.Console({
        format: winston.format.combine(
          winston.format.timestamp(),
          winston.format.colorize(),
          winston.format.printf(({ level, message, timestamp, context, ...meta }) => {
            const ctx = context ? `[${context}] ` : '';
            const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
            return `${timestamp} ${level} ${ctx}${message}${metaStr}`;
          }),
        ),
      }),
    ],
  });

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger,
  });

  // WebSocket adapter
  app.useWebSocketAdapter(new IoAdapter(app));

  // Request ids, access log and metrics; finish in-flight requests when the container is stopped
  app.use(requestContext(app.get(MetricsService)));
  app.enableShutdownHooks();

  // Static media files served from local disk volume
  app.useStaticAssets(process.env.MEDIA_STORAGE_PATH || '/app/media', {
    prefix: '/media-files/',
  });

  // Global prefix
  app.setGlobalPrefix('api', { exclude: ['/health', '/ws'] });

  // Versioning
  app.enableVersioning({ type: VersioningType.URI });

  // CORS — FRONTEND_URL may be a comma-separated list (e.g. nginx + direct Vite origins)
  const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000').split(',').map((o) => o.trim());
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  // Global validation pipe — sanitises and validates all incoming DTOs
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,        // strip unknown properties
      forbidNonWhitelisted: false,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Global exception filter — structured error responses, no silent failures
  app.useGlobalFilters(new HttpExceptionFilter());

  // Global response envelope interceptor — ClassSerializerInterceptor runs first so @Exclude()
  // decorators (e.g. User.passwordHash/refreshTokenHash) are stripped before the envelope wraps it
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)), new TransformInterceptor());

  // Swagger / OpenAPI (auto-generated, not hand-written)
  const config = new DocumentBuilder()
    .setTitle('Social Commerce Platform API')
    .setDescription('Phase 1 REST API — social + commerce platform')
    .setVersion('1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'JWT')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: { persistAuthorization: true },
  });

  const port = process.env.APP_PORT || 4000;
  await app.listen(port);
  logger.log(`Backend running on http://localhost:${port}`, 'Bootstrap');
  logger.log(`Swagger docs: http://localhost:${port}/api/docs`, 'Bootstrap');
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
