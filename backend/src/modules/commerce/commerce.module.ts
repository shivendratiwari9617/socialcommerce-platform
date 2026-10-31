import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { CommerceController } from './commerce.controller';
import { CommerceService } from './commerce.service';
import { Order, Booking, Transaction, Product } from '../../database/entities/commerce.entity';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order, Booking, Transaction, Product]),
    BullModule.registerQueue({ name: 'notifications' }),
    AuditModule,
    AuthModule,
  ],
  controllers: [CommerceController],
  providers: [CommerceService],
  exports: [CommerceService],
})
export class CommerceModule {}
