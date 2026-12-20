import { Global, Injectable, Module, ServiceUnavailableException, Controller, Get } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { FeatureFlag } from '../../database/entities/feature-flag.entity';

// The switches that exist. Each is enforced in the code path named here.
export const KNOWN_FLAGS: Record<string, string> = {
  checkout: 'Placing orders and booking services',
  ads: 'Showing ads in feeds',
  signups: 'Creating new accounts',
};

const CACHE_MS = 5000;

@Injectable()
export class FlagsService {
  private cache = new Map<string, { enabled: boolean; expires: number }>();

  constructor(@InjectRepository(FeatureFlag) private readonly repo: Repository<FeatureFlag>) {}

  async isEnabled(key: string): Promise<boolean> {
    const hit = this.cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.enabled;
    const row = await this.repo.findOne({ where: { key } });
    const enabled = row ? row.enabled : true;
    this.cache.set(key, { enabled, expires: Date.now() + CACHE_MS });
    return enabled;
  }

  async assertEnabled(key: string, message: string) {
    if (!(await this.isEnabled(key))) throw new ServiceUnavailableException(message);
  }

  async all(): Promise<Array<{ key: string; description: string; enabled: boolean; note: string | null }>> {
    const rows = await this.repo.find();
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return Object.entries(KNOWN_FLAGS).map(([key, description]) => ({
      key, description, enabled: byKey.get(key)?.enabled ?? true, note: byKey.get(key)?.note ?? null,
    }));
  }

  async set(key: string, enabled: boolean, note: string | null, actorId: string) {
    await this.repo.query(
      `INSERT INTO feature_flags (id, key, enabled, note, created_by, updated_by, version)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4, $4, 1)
       ON CONFLICT (key) DO UPDATE SET enabled = $2, note = $3, updated_by = $4, updated_at = now()`,
      [key, enabled, note, actorId],
    );
    this.cache.delete(key); // other instances pick the change up within CACHE_MS
  }
}

@ApiTags('Flags')
@Controller('flags')
export class FlagsController {
  constructor(private readonly flags: FlagsService) {}

  // Public: the sign-up page needs to know whether registration is open before anyone is logged in
  @Get()
  @ApiOperation({ summary: 'Which features are switched on' })
  async list() {
    return Object.fromEntries((await this.flags.all()).map((f) => [f.key, f.enabled]));
  }
}

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([FeatureFlag])],
  controllers: [FlagsController],
  providers: [FlagsService],
  exports: [FlagsService],
})
export class FlagsModule {}
