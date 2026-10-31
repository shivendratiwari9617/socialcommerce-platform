import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GrowthController } from './growth.controller';
import { DealsService } from './deals.service';
import { LoyaltyService } from './loyalty.service';
import { AffiliateService } from './affiliate.service';
import { AffiliateLink } from '../../database/entities/growth.entity';
import { BusinessProfile, Product } from '../../database/entities/commerce.entity';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [TypeOrmModule.forFeature([AffiliateLink, BusinessProfile, Product]), AuditModule, AuthModule],
  controllers: [GrowthController],
  providers: [DealsService, LoyaltyService, AffiliateService],
  exports: [LoyaltyService, AffiliateService],
})
export class GrowthModule {}
