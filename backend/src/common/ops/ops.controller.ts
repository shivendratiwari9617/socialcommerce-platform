import { Controller, Get, Res, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { InjectDataSource } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import IORedis from 'ioredis';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../modules/auth/guards/roles.guard';
import { Roles } from '../../modules/auth/decorators/roles.decorator';
import { UserRole } from '../../database/entities/user.entity';
import { MetricsService } from './metrics.service';

@ApiTags('Operations')
@Controller('ops')
export class OpsController {
  private redis?: IORedis;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly metrics: MetricsService,
    private readonly config: ConfigService,
  ) {}

  private client() {
    this.redis ??= new IORedis({
      host: this.config.get('REDIS_HOST', 'redis'),
      port: this.config.get<number>('REDIS_PORT', 6379),
      maxRetriesPerRequest: 1,
      commandTimeout: 2000,
      connectTimeout: 2000,
    });
    return this.redis;
  }

  // Readiness: can this instance serve traffic? Orchestrators stop routing to it when this returns 503.
  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe: checks the database and Redis' })
  async ready() {
    const checks: Record<string, string> = {};
    try { await this.dataSource.query('SELECT 1'); checks.postgres = 'ok'; } catch { checks.postgres = 'down'; }
    try { checks.redis = (await this.client().ping()) === 'PONG' ? 'ok' : 'down'; } catch { checks.redis = 'down'; }
    const ok = Object.values(checks).every((v) => v === 'ok');
    if (!ok) throw new ServiceUnavailableException({ status: 'unavailable', checks });
    return { status: 'ok', checks };
  }

  @Get('metrics')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Prometheus metrics for this instance (admin only)' })
  scrape(@Res() res: any) {
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(this.metrics.render());
  }
}
