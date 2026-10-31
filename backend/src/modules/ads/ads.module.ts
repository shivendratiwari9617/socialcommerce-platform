import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { BullModule } from '@nestjs/bullmq';
import { memoryStorage } from 'multer';
import { AdsController } from './ads.controller';
import { AdsService } from './ads.service';
import { AdServingService } from './ad-serving.service';
import { AdWallet, AdCampaign, AdImpression, AdHide } from '../../database/entities/ads.entity';
import { Post } from '../../database/entities/post.entity';
import { User } from '../../database/entities/user.entity';
import { AuditModule } from '../../common/audit/audit.module';
import { StorageModule } from '../../common/storage/storage.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AdWallet, AdCampaign, AdImpression, AdHide, Post, User]),
    MulterModule.register({ storage: memoryStorage() }),
    BullModule.registerQueue({ name: 'notifications' }),
    AuditModule,
    StorageModule,
    AuthModule,
  ],
  controllers: [AdsController],
  providers: [AdsService, AdServingService],
})
export class AdsModule {}
