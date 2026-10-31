import { Injectable, NotFoundException, ConflictException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Block, Mute, Report, ReportReason, ReportStatus } from '../../database/entities/moderation.entity';
import { AuditService } from '../../common/audit/audit.service';
import { PaginationDto, paginate } from '../../common/pagination/pagination.dto';

@Injectable()
export class ModerationService {
  private readonly logger = new Logger(ModerationService.name);

  constructor(
    @InjectRepository(Block) private readonly blockRepo: Repository<Block>,
    @InjectRepository(Mute) private readonly muteRepo: Repository<Mute>,
    @InjectRepository(Report) private readonly reportRepo: Repository<Report>,
    private readonly audit: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  async block(blockerId: string, blockedId: string, ipAddress: string) {
    // The (blocker, blocked) pair is unique, so an earlier unblock leaves a soft-deleted row to restore
    const existing = await this.blockRepo.findOne({ where: { blockerId, blockedId }, withDeleted: true });
    if (existing && !existing.deletedAt) throw new ConflictException('Already blocked');

    return this.dataSource.transaction(async (manager) => {
      let block = existing;
      if (block) {
        await manager.restore(Block, { id: block.id });
      } else {
        block = manager.create(Block, { blockerId, blockedId, createdBy: blockerId });
        await manager.save(Block, block);
      }
      await this.audit.log({ actorId: blockerId, action: 'BLOCK_USER', entityType: 'User', entityId: blockedId, ipAddress, manager });
      return block;
    });
  }

  async unblock(blockerId: string, blockedId: string, ipAddress: string) {
    const existing = await this.blockRepo.findOne({ where: { blockerId, blockedId } });
    if (!existing) throw new NotFoundException('Not blocked');
    await this.dataSource.transaction(async (manager) => {
      await manager.softDelete(Block, { blockerId, blockedId });
      await this.audit.log({ actorId: blockerId, action: 'UNBLOCK_USER', entityType: 'User', entityId: blockedId, ipAddress, manager });
    });
  }

  async mute(muterId: string, mutedId: string, ipAddress: string) {
    const existing = await this.muteRepo.findOne({ where: { muterId, mutedId }, withDeleted: true });
    if (existing && !existing.deletedAt) throw new ConflictException('Already muted');

    return this.dataSource.transaction(async (manager) => {
      let mute = existing;
      if (mute) {
        await manager.restore(Mute, { id: mute.id });
      } else {
        mute = manager.create(Mute, { muterId, mutedId, createdBy: muterId });
        await manager.save(Mute, mute);
      }
      await this.audit.log({ actorId: muterId, action: 'MUTE_USER', entityType: 'User', entityId: mutedId, ipAddress, manager });
      return mute;
    });
  }

  async unmute(muterId: string, mutedId: string, ipAddress: string) {
    const existing = await this.muteRepo.findOne({ where: { muterId, mutedId } });
    if (!existing) throw new NotFoundException('Not muted');
    await this.dataSource.transaction(async (manager) => {
      await manager.softDelete(Mute, { muterId, mutedId });
      await this.audit.log({ actorId: muterId, action: 'UNMUTE_USER', entityType: 'User', entityId: mutedId, ipAddress, manager });
    });
  }

  async report(
    reporterId: string,
    entityType: string,
    entityId: string,
    reason: ReportReason,
    description: string | null,
    ipAddress: string,
  ) {
    // Basic automated flagging score
    const autoFlagScore = reason === ReportReason.SPAM ? 0.9 : reason === ReportReason.VIOLENCE ? 0.8 : 0.3;

    return this.dataSource.transaction(async (manager) => {
      const report = manager.create(Report, {
        reporterId,
        entityType,
        entityId,
        reason,
        description,
        status: ReportStatus.PENDING,
        autoFlagScore,
        autoFlagReasons: [reason],
        createdBy: reporterId,
      });
      await manager.save(Report, report);
      await this.audit.log({
        actorId: reporterId, action: 'REPORT_CONTENT', entityType, entityId,
        afterState: { reason, autoFlagScore }, ipAddress, manager,
      });
      return report;
    });
  }

  async getModerationQueue(pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.reportRepo.findAndCount({
      where: { status: ReportStatus.PENDING },
      order: { autoFlagScore: 'DESC', createdAt: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return paginate(items, total, page, limit);
  }

  async reviewReport(reportId: string, moderatorId: string, status: ReportStatus, note: string | null) {
    const report = await this.reportRepo.findOne({ where: { id: reportId } });
    if (!report) throw new NotFoundException('Report not found');
    await this.reportRepo.update(reportId, { status, reviewedBy: moderatorId, reviewedAt: new Date(), moderatorNote: note });
    await this.audit.log({ actorId: moderatorId, action: 'REVIEW_REPORT', entityType: 'Report', entityId: reportId, afterState: { status } });
  }

  async isBlocked(userAId: string, userBId: string): Promise<boolean> {
    const count = await this.blockRepo.count({
      where: [{ blockerId: userAId, blockedId: userBId }, { blockerId: userBId, blockedId: userAId }],
    });
    return count > 0;
  }
}
