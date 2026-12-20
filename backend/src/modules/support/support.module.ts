import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { SupportController } from './support.controller';
import { SupportService } from './support.service';
import { SupportTicket, SupportMessage } from '../../database/entities/support.entity';
import { User } from '../../database/entities/user.entity';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([SupportTicket, SupportMessage, User]),
    BullModule.registerQueue({ name: 'notifications' }),
    AuditModule,
    AuthModule,
  ],
  controllers: [SupportController],
  providers: [SupportService],
})
export class SupportModule {}
