import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';

import { User, UserRole, AccountStatus } from '../../database/entities/user.entity';
import { AuditLog } from '../../database/entities/audit-log.entity';
import { AuditService } from '../../common/audit/audit.service';
import { FlagsService, KNOWN_FLAGS } from '../../common/flags/flags.module';
import { AdminUsersQueryDto, AuditQueryDto } from './dto/admin.dto';

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(AuditLog) private readonly auditRepo: Repository<AuditLog>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly flags: FlagsService,
  ) {}

  private view(u: User) {
    return {
      id: u.id, username: u.username, displayName: u.displayName, email: u.email, role: u.role, status: u.status,
      profileType: u.profileType, emailVerified: u.emailVerified, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt,
    };
  }

  async listUsers(q: AdminUsersQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const qb = this.userRepo.createQueryBuilder('u');
    if (q.q) {
      qb.andWhere(`(u.username ILIKE :q ESCAPE '\\' OR u.email ILIKE :q ESCAPE '\\' OR u.display_name ILIKE :q ESCAPE '\\')`, { q: `%${escapeLike(q.q)}%` });
    }
    if (q.status) qb.andWhere('u.status = :status', { status: q.status });
    if (q.role) qb.andWhere('u.role = :role', { role: q.role });
    const [rows, total] = await qb.orderBy('u.createdAt', 'DESC').skip((page - 1) * limit).take(limit).getManyAndCount();
    return { success: true, data: rows.map((u) => this.view(u)), meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async getUser(id: string) {
    const u = await this.userRepo.findOne({ where: { id } });
    if (!u) throw new NotFoundException('User not found');
    const [counts] = await this.dataSource.query(
      `SELECT (SELECT count(*) FROM posts WHERE user_id = $1 AND deleted_at IS NULL) AS posts,
              (SELECT count(*) FROM orders WHERE customer_id = $1) AS orders,
              (SELECT count(*) FROM support_tickets WHERE user_id = $1 AND status <> 'solved') AS open_tickets`,
      [id],
    );
    return { ...this.view(u), counts: { posts: Number(counts.posts), orders: Number(counts.orders), openTickets: Number(counts.open_tickets) } };
  }

  async suspend(actorId: string, id: string, reason: string, ipAddress: string) {
    if (actorId === id) throw new BadRequestException('You cannot suspend yourself');
    const u = await this.userRepo.findOne({ where: { id } });
    if (!u) throw new NotFoundException('User not found');
    if (u.role === UserRole.ADMIN) throw new ForbiddenException('Admins cannot be suspended here');
    await this.userRepo.update(id, { status: AccountStatus.SUSPENDED, refreshTokenHash: null, updatedBy: actorId });
    await this.audit.log({ actorId, action: 'ADMIN_SUSPEND_USER', entityType: 'User', entityId: id, beforeState: { status: u.status }, afterState: { status: 'suspended' }, metadata: { reason }, ipAddress });
    return this.getUser(id);
  }

  async reactivate(actorId: string, id: string, ipAddress: string) {
    const u = await this.userRepo.findOne({ where: { id } });
    if (!u) throw new NotFoundException('User not found');
    if (u.status !== AccountStatus.SUSPENDED) throw new BadRequestException('This account is not suspended');
    await this.userRepo.update(id, { status: AccountStatus.ACTIVE, updatedBy: actorId });
    await this.audit.log({ actorId, action: 'ADMIN_REACTIVATE_USER', entityType: 'User', entityId: id, beforeState: { status: u.status }, afterState: { status: 'active' }, ipAddress });
    return this.getUser(id);
  }

  async setRole(actorId: string, id: string, role: string, ipAddress: string) {
    if (actorId === id) throw new BadRequestException('You cannot change your own role');
    const u = await this.userRepo.findOne({ where: { id } });
    if (!u) throw new NotFoundException('User not found');
    await this.userRepo.update(id, { role: role as UserRole, updatedBy: actorId });
    await this.audit.log({ actorId, action: 'ADMIN_SET_ROLE', entityType: 'User', entityId: id, beforeState: { role: u.role }, afterState: { role }, ipAddress });
    return this.getUser(id);
  }

  // ── Feature flags ──

  listFlags() {
    return this.flags.all();
  }

  async setFlag(actorId: string, key: string, enabled: boolean, note: string | undefined, ipAddress: string) {
    if (!(key in KNOWN_FLAGS)) throw new NotFoundException('Unknown feature flag');
    await this.flags.set(key, enabled, note ?? null, actorId);
    await this.audit.log({ actorId, action: 'ADMIN_SET_FLAG', entityType: 'FeatureFlag', metadata: { key, enabled, note }, ipAddress });
    return this.flags.all();
  }

  // ── Audit trail ──

  async auditTrail(q: AuditQueryDto) {
    const qb = this.auditRepo.createQueryBuilder('a');
    if (q.action) qb.andWhere('a.action = :action', { action: q.action });
    if (q.entityType) qb.andWhere('a.entity_type = :et', { et: q.entityType });
    if (q.actorId) qb.andWhere('a.actor_id = :actor', { actor: q.actorId });
    const rows = await qb.orderBy('a.timestamp', 'DESC').take(q.limit ?? 50).getMany();
    return rows.map((a) => ({
      id: a.id, createdAt: a.timestamp, actorId: a.actorId, action: a.action, entityType: a.entityType, entityId: a.entityId, metadata: a.metadata,
    }));
  }
}
