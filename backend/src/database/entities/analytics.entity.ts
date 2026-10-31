import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

export enum AnalyticsEventType {
  POST_VIEW = 'post_view',
  PROFILE_VIEW = 'profile_view',
  PRODUCT_VIEW = 'product_view',
  STORY_VIEW = 'story_view',
  SEARCH = 'search',
  CLICK_CTA = 'click_cta',
}

@Entity('analytics_events')
@Index(['entityType', 'entityId', 'createdAt'])
@Index(['userId', 'createdAt'])
@Index(['eventType', 'createdAt'])
export class AnalyticsEvent extends BaseEntity {
  @Column({ type: 'varchar', length: 64, name: 'event_type' })
  eventType: string;

  @Column({ type: 'uuid', name: 'user_id', nullable: true })
  userId: string | null;

  @Column({ type: 'uuid', name: 'entity_id', nullable: true })
  entityId: string | null;

  @Column({ type: 'varchar', length: 128, name: 'entity_type', nullable: true })
  entityType: string | null;

  @Column({ type: 'inet', name: 'ip_address', nullable: true })
  ipAddress: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, any> | null;
}
