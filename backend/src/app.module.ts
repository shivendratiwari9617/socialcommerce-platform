import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { BullModule } from '@nestjs/bullmq';

import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { PostsModule } from './modules/posts/posts.module';
import { FeedModule } from './modules/feed/feed.module';
import { SocialModule } from './modules/social/social.module';
import { MessagingModule } from './modules/messaging/messaging.module';
import { StoriesModule } from './modules/stories/stories.module';
import { SearchModule } from './modules/search/search.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { BusinessModule } from './modules/business/business.module';
import { CommerceModule } from './modules/commerce/commerce.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { ModerationModule } from './modules/moderation/moderation.module';
import { HealthModule } from './modules/health/health.module';
import { StorageModule } from './common/storage/storage.module';
import { AuditModule } from './common/audit/audit.module';
import { MailModule } from './common/mail/mail.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { ScheduledPostsModule } from './modules/scheduled-posts/scheduled-posts.module';
import { AdsModule } from './modules/ads/ads.module';
import { MarketInsightsModule } from './modules/market-insights/market-insights.module';
import { GrowthModule } from './modules/growth/growth.module';
import { OpsModule } from './common/ops/ops.module';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { FlagsModule } from './common/flags/flags.module';
import { PrivacyModule } from './modules/privacy/privacy.module';
import { AdminModule } from './modules/admin/admin.module';
import { SupportModule } from './modules/support/support.module';
import { entities } from './database/entities';

@Module({
  imports: [
    // Config — reads .env file
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env'] }),

    // PostgreSQL via TypeORM
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.get<string>('DATABASE_URL'),
        entities,
        synchronize: config.get('NODE_ENV') !== 'production', // use migrations in prod
        logging: config.get('NODE_ENV') === 'development' ? ['error', 'warn'] : ['error'],
        poolSize: 20,
        connectTimeoutMS: 5000,
        extra: {
          max: 20,
          connectionTimeoutMillis: 5000,
          idleTimeoutMillis: 30000,
        },
      }),
      inject: [ConfigService],
    }),

    // Redis via BullMQ
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get('REDIS_HOST', 'redis'),
          port: config.get<number>('REDIS_PORT', 6379),
        },
      }),
      inject: [ConfigService],
    }),

    // Rate limiting (global — applied to every endpoint unless overridden)
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: config.get<number>('RATE_LIMIT_TTL', 60) * 1000,
            limit: config.get<number>('RATE_LIMIT_MAX', 100),
          },
        ],
      }),
      inject: [ConfigService],
    }),

    // Cron jobs
    ScheduleModule.forRoot(),

    // Shared infrastructure
    StorageModule,
    AuditModule,
    MailModule,
    OpsModule,
    IdempotencyModule,
    FlagsModule,

    // Feature modules
    HealthModule,
    AuthModule,
    UsersModule,
    PostsModule,
    FeedModule,
    SocialModule,
    MessagingModule,
    StoriesModule,
    SearchModule,
    NotificationsModule,
    BusinessModule,
    CommerceModule,
    AnalyticsModule,
    ModerationModule,
    SubscriptionsModule,
    ScheduledPostsModule,
    AdsModule,
    MarketInsightsModule,
    GrowthModule,
    PrivacyModule,
    AdminModule,
    SupportModule,
  ],
})
export class AppModule {}
