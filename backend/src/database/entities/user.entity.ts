import {
  Entity,
  Column,
  Index,
  OneToOne,
  OneToMany,
  ManyToMany,
  JoinColumn,
  BeforeInsert,
  BeforeUpdate,
} from 'typeorm';
import { Exclude } from 'class-transformer';
import * as bcrypt from 'bcrypt';
import { BaseEntity } from './base.entity';

export enum UserRole {
  USER = 'user',
  BUSINESS = 'business',
  ADMIN = 'admin',
  MODERATOR = 'moderator',
}

export enum ProfileType {
  PERSONAL = 'personal',
  CREATOR = 'creator',
  BUSINESS = 'business',
}

export enum AccountStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  PENDING_VERIFICATION = 'pending_verification',
  DEACTIVATED = 'deactivated',
}

@Entity('users')
@Index(['email'], { unique: true, where: '"deleted_at" IS NULL' })
@Index(['username'], { unique: true, where: '"deleted_at" IS NULL' })
export class User extends BaseEntity {
  @Column({ type: 'varchar', length: 320 })
  email: string;

  @Column({ type: 'varchar', length: 64 })
  username: string;

  @Column({ type: 'varchar', length: 255, name: 'password_hash', nullable: true })
  @Exclude()
  passwordHash: string | null;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.USER })
  role: UserRole;

  @Column({ type: 'enum', enum: ProfileType, name: 'profile_type', default: ProfileType.PERSONAL })
  profileType: ProfileType;

  @Column({ type: 'enum', enum: AccountStatus, default: AccountStatus.ACTIVE })
  status: AccountStatus;

  @Column({ type: 'varchar', length: 255, name: 'display_name' })
  displayName: string;

  @Column({ type: 'varchar', length: 255, name: 'first_name', nullable: true })
  firstName: string | null;

  @Column({ type: 'varchar', length: 255, name: 'last_name', nullable: true })
  lastName: string | null;

  @Column({ type: 'date', name: 'date_of_birth', nullable: true })
  dateOfBirth: Date | null;

  @Column({ type: 'varchar', length: 255, name: 'phone', nullable: true })
  phone: string | null;

  @Column({ type: 'boolean', name: 'email_verified', default: false })
  emailVerified: boolean;

  @Column({ type: 'boolean', name: 'phone_verified', default: false })
  phoneVerified: boolean;

  @Column({ type: 'boolean', name: 'is_private', default: false })
  isPrivate: boolean;

  @Column({ type: 'varchar', length: 255, name: 'avatar_url', nullable: true })
  avatarUrl: string | null;

  @Column({ type: 'varchar', length: 255, name: 'cover_url', nullable: true })
  coverUrl: string | null;

  @Column({ type: 'text', name: 'bio', nullable: true })
  bio: string | null;

  @Column({ type: 'varchar', length: 255, name: 'website_url', nullable: true })
  websiteUrl: string | null;

  @Column({ type: 'varchar', length: 128, name: 'location', nullable: true })
  location: string | null;

  @Column({ type: 'varchar', length: 64, name: 'oauth_provider', nullable: true })
  oauthProvider: string | null;

  @Column({ type: 'varchar', length: 255, name: 'oauth_id', nullable: true })
  oauthId: string | null;

  @Column({ type: 'varchar', length: 255, name: 'refresh_token_hash', nullable: true })
  @Exclude()
  refreshTokenHash: string | null;

  @Column({ type: 'timestamptz', name: 'last_login_at', nullable: true })
  lastLoginAt: Date | null;

  @Column({ type: 'jsonb', name: 'notification_settings', nullable: true, default: () => "'{}'" })
  notificationSettings: Record<string, boolean>;

  @Column({ type: 'jsonb', name: 'privacy_settings', nullable: true, default: () => "'{}'" })
  privacySettings: Record<string, string>;

  // Pro access lasts until this moment; null means never subscribed
  @Column({ type: 'timestamptz', name: 'pro_until', nullable: true })
  proUntil: Date | null;

  // Opt-in to having anonymised, aggregated activity included in market reports (off by default)
  @Column({ type: 'boolean', name: 'insights_consent', default: false })
  insightsConsent: boolean;

  @Column({ type: 'timestamptz', name: 'insights_consent_at', nullable: true })
  insightsConsentAt: Date | null;

  @Column({ type: 'varchar', length: 16, name: 'insights_consent_version', nullable: true })
  insightsConsentVersion: string | null;

  @Column({ type: 'varchar', length: 24, name: 'profile_theme', default: 'default' })
  profileTheme: string;

  // Link-in-bio list: [{ label, url }]
  @Column({ type: 'jsonb', name: 'profile_links', default: () => "'[]'" })
  profileLinks: Array<{ label: string; url: string }>;

  // Stats — denormalized for fast reads, updated by triggers/workers
  @Column({ type: 'integer', name: 'followers_count', default: 0 })
  followersCount: number;

  @Column({ type: 'integer', name: 'following_count', default: 0 })
  followingCount: number;

  @Column({ type: 'integer', name: 'posts_count', default: 0 })
  postsCount: number;

  @BeforeInsert()
  async hashPasswordOnInsert() {
    if (this.passwordHash && !this.passwordHash.startsWith('$2b$')) {
      this.passwordHash = await bcrypt.hash(this.passwordHash, 12);
    }
  }

  async validatePassword(plainText: string): Promise<boolean> {
    if (!this.passwordHash) return false;
    return bcrypt.compare(plainText, this.passwordHash);
  }
}
