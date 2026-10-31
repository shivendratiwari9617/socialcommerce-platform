import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MarketInsightsController, MarketInsightsApiController } from './market-insights.controller';
import { MarketInsightsService } from './market-insights.service';
import { ApiKeyGuard } from './api-key.guard';
import { User } from '../../database/entities/user.entity';
import { InsightApiKey, InsightSubscription } from '../../database/entities/insights.entity';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [TypeOrmModule.forFeature([User, InsightApiKey, InsightSubscription]), AuditModule, AuthModule],
  controllers: [MarketInsightsController, MarketInsightsApiController],
  providers: [MarketInsightsService, ApiKeyGuard],
})
export class MarketInsightsModule {}
