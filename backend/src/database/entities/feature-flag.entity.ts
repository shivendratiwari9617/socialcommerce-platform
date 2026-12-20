import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

// Kill switches and gradual rollouts: a missing row means the feature is on
@Entity('feature_flags')
@Index(['key'], { unique: true })
export class FeatureFlag extends BaseEntity {
  @Column({ type: 'varchar', length: 60 })
  key: string;

  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @Column({ type: 'varchar', length: 200, nullable: true })
  note: string | null;
}
