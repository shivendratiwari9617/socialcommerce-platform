import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { CommerceController } from './commerce.controller';
import { CommerceService } from './commerce.service';
import { Order, Booking, Transaction, Product, BusinessProfile } from '../../database/entities/commerce.entity';
import { User } from '../../database/entities/user.entity';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { GrowthModule } from '../growth/growth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order, Booking, Transaction, Product, BusinessProfile, User]),
    BullModule.registerQueue({ name: 'notifications' }),
    AuditModule,
    AuthModule,
    GrowthModule,
  ],
  controllers: [CommerceController],
  providers: [CommerceService],
  exports: [CommerceService],
})
export class CommerceModule {}
