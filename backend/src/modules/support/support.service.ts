import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Repository, DataSource, In } from 'typeorm';

import { SupportTicket, SupportMessage } from '../../database/entities/support.entity';
import { User, ProfileType } from '../../database/entities/user.entity';
import { isProUser } from '../auth/guards/pro.guard';
import { AuditService } from '../../common/audit/audit.service';
import { CreateTicketDto } from './dto/support.dto';

const MAX_OPEN_TICKETS = 5;
// First-reply targets shown to members and used to flag late tickets for staff
const SLA_HOURS = { priority: 4, normal: 24 } as const;

@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);

  constructor(
    @InjectRepository(SupportTicket) private readonly ticketRepo: Repository<SupportTicket>,
    @InjectRepository(SupportMessage) private readonly messageRepo: Repository<SupportMessage>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectQueue('notifications') private readonly notifQueue: Queue,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  private withSla(t: SupportTicket) {
    const target = SLA_HOURS[t.priority];
    const due = new Date(t.lastMessageAt.getTime() + target * 3_600_000);
    return { ...t, slaTargetHours: target, overdue: t.status === 'open' && due.getTime() < Date.now() };
  }

  // ── Member side ──

  async create(user: User, dto: CreateTicketDto, ipAddress: string) {
    const open = await this.ticketRepo.count({ where: { userId: user.id, status: In(['open', 'pending']) } });
    if (open >= MAX_OPEN_TICKETS) throw new BadRequestException(`You already have ${MAX_OPEN_TICKETS} open tickets. Close one before opening another.`);
    const priority = isProUser(user) || user.profileType === ProfileType.BUSINESS ? 'priority' : 'normal';
    const ticket = await this.dataSource.transaction(async (m) => {
      const t = await m.save(SupportTicket, m.create(SupportTicket, {
        userId: user.id, subject: dto.subject.trim(), category: dto.category, priority, status: 'open', lastMessageAt: new Date(), createdBy: user.id,
      }));
      await m.save(SupportMessage, m.create(SupportMessage, { ticketId: t.id, authorId: user.id, isStaff: false, body: dto.body.trim(), createdBy: user.id }));
      await this.audit.log({ actorId: user.id, action: 'SUPPORT_TICKET_CREATED', entityType: 'SupportTicket', entityId: t.id, metadata: { priority, category: dto.category }, ipAddress, manager: m });
      return t;
    });
    return this.withSla(ticket);
  }

  async listMine(userId: string) {
    const rows = await this.ticketRepo.find({ where: { userId }, order: { lastMessageAt: 'DESC' }, take: 50 });
    return rows.map((t) => this.withSla(t));
  }

  private async messagesFor(ticketId: string) {
    const msgs = await this.messageRepo.find({ where: { ticketId }, order: { createdAt: 'ASC' }, take: 200 });
    return msgs.map((m) => ({ id: m.id, isStaff: m.isStaff, body: m.body, createdAt: m.createdAt }));
  }

  async getMine(userId: string, id: string) {
    const t = await this.ticketRepo.findOne({ where: { id, userId } });
    if (!t) throw new NotFoundException('Ticket not found');
    return { ...this.withSla(t), messages: await this.messagesFor(id) };
  }

  async reply(userId: string, id: string, body: string) {
    const t = await this.ticketRepo.findOne({ where: { id, userId } });
    if (!t) throw new NotFoundException('Ticket not found');
    await this.dataSource.transaction(async (m) => {
      await m.save(SupportMessage, m.create(SupportMessage, { ticketId: id, authorId: userId, isStaff: false, body: body.trim(), createdBy: userId }));
      // Any message from the member puts the ticket back in our queue, including a solved one
      await m.update(SupportTicket, { id }, { status: 'open', lastMessageAt: new Date(), updatedBy: userId });
    });
    return this.getMine(userId, id);
  }

  async close(userId: string, id: string) {
    const t = await this.ticketRepo.findOne({ where: { id, userId } });
    if (!t) throw new NotFoundException('Ticket not found');
    await this.ticketRepo.update(id, { status: 'solved', updatedBy: userId });
    return this.getMine(userId, id);
  }

  // ── Staff side ──

  async listAll(status: string | undefined) {
    const qb = this.ticketRepo.createQueryBuilder('t').where('t.status = :s', { s: status ?? 'open' });
    // Priority accounts first, then whoever has waited longest
    const rows = await qb.orderBy(`CASE t.priority WHEN 'priority' THEN 0 ELSE 1 END`, 'ASC').addOrderBy('t.last_message_at', 'ASC').limit(100).getMany();
    const users = rows.length ? await this.userRepo.find({ where: { id: In(rows.map((r) => r.userId)) }, select: ['id', 'username', 'displayName'] }) : [];
    const byId = new Map(users.map((u) => [u.id, u]));
    return rows.map((t) => ({ ...this.withSla(t), user: byId.get(t.userId) ?? null }));
  }

  async getAny(id: string) {
    const t = await this.ticketRepo.findOne({ where: { id } });
    if (!t) throw new NotFoundException('Ticket not found');
    const user = await this.userRepo.findOne({ where: { id: t.userId }, select: ['id', 'username', 'displayName', 'email'] });
    return { ...this.withSla(t), user, messages: await this.messagesFor(id) };
  }

  async staffReply(staff: User, id: string, body: string, status: 'pending' | 'solved' | undefined, ipAddress: string) {
    const t = await this.ticketRepo.findOne({ where: { id } });
    if (!t) throw new NotFoundException('Ticket not found');
    const next = status ?? 'pending';
    await this.dataSource.transaction(async (m) => {
      await m.save(SupportMessage, m.create(SupportMessage, { ticketId: id, authorId: staff.id, isStaff: true, body: body.trim(), createdBy: staff.id }));
      await m.update(SupportTicket, { id }, { status: next, lastMessageAt: new Date(), updatedBy: staff.id });
      await this.audit.log({ actorId: staff.id, action: 'SUPPORT_REPLY', entityType: 'SupportTicket', entityId: id, afterState: { status: next }, ipAddress, manager: m });
    });
    await this.notifQueue.add('support_reply', {
      recipientId: t.userId, actorId: staff.id, ticketId: id,
      message: next === 'solved' ? `Support replied and marked "${t.subject}" as solved` : `Support replied to "${t.subject}"`,
    }).catch((err) => this.logger.warn(`Could not queue support notification: ${err.message}`));
    return this.getAny(id);
  }
}
