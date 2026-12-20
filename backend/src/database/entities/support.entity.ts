import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

export const TICKET_CATEGORIES = ['account', 'orders', 'payments', 'safety', 'other'] as const;

@Entity('support_tickets')
@Index(['userId', 'status'])
@Index(['status', 'priority', 'lastMessageAt'])
export class SupportTicket extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'varchar', length: 120 })
  subject: string;

  @Column({ type: 'varchar', length: 16, default: 'other' })
  category: string;

  // open: waiting for us. pending: waiting for the member. solved: closed (a new message reopens it)
  @Column({ type: 'varchar', length: 10, default: 'open' })
  status: 'open' | 'pending' | 'solved';

  // Pro members and business accounts are answered first
  @Column({ type: 'varchar', length: 10, default: 'normal' })
  priority: 'priority' | 'normal';

  @Column({ type: 'timestamptz', name: 'last_message_at', default: () => 'now()' })
  lastMessageAt: Date;
}

@Entity('support_messages')
@Index(['ticketId', 'createdAt'])
export class SupportMessage extends BaseEntity {
  @Column({ type: 'uuid', name: 'ticket_id' })
  ticketId: string;

  @Column({ type: 'uuid', name: 'author_id' })
  authorId: string;

  @Column({ type: 'boolean', name: 'is_staff', default: false })
  isStaff: boolean;

  @Column({ type: 'text' })
  body: string;
}
