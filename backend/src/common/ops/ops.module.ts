import { Global, Module } from '@nestjs/common';
import { OpsController } from './ops.controller';
import { MetricsService } from './metrics.service';
import { AuthModule } from '../../modules/auth/auth.module';

@Global()
@Module({
  imports: [AuthModule],
  controllers: [OpsController],
  providers: [MetricsService],
  exports: [MetricsService],
})
export class OpsModule {}
