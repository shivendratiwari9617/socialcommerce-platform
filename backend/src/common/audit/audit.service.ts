import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, EntityManager } from 'typeorm';
import { AuditLog } from '../../database/entities/audit-log.entity';

export interface AuditParams {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeState?: Record<string, any> | null;
  afterState?: Record<string, any> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, any> | null;
  manager?: EntityManager; // pass to write in the same transaction
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
  ) {}

  /**
   * Write an audit log entry. If `manager` is provided, uses that
   * EntityManager (same transaction). Otherwise uses the default repo.
   */
  async log(params: AuditParams): Promise<void> {
    try {
      const entry = new AuditLog();
      entry.actorId = params.actorId ?? null;
      entry.action = params.action;
      entry.entityType = params.entityType;
      entry.entityId = params.entityId ?? null;
      entry.beforeState = params.beforeState ?? null;
      entry.afterState = params.afterState ?? null;
      entry.ipAddress = params.ipAddress ?? null;
      entry.userAgent = params.userAgent ?? null;
      entry.metadata = params.metadata ?? null;

      if (params.manager) {
        await params.manager.save(AuditLog, entry);
      } else {
        await this.auditRepo.save(entry);
      }
    } catch (err) {
      // Audit failures are logged but must not block the main operation
      this.logger.error('Failed to write audit log entry', { error: err, params });
    }
  }
}
