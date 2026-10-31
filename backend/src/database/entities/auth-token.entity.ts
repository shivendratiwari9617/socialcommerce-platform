import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

export enum AuthTokenType {
  PASSWORD_RESET = 'password_reset',
  EMAIL_VERIFY = 'email_verify',
}

// Only a SHA-256 hash of the emailed token is stored, so a database leak cannot be used to reset accounts
@Entity('auth_tokens')
@Index(['tokenHash'], { unique: true })
@Index(['userId', 'type'])
export class AuthToken extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'varchar', length: 32 })
  type: AuthTokenType;

  @Column({ type: 'varchar', length: 64, name: 'token_hash' })
  tokenHash: string;

  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', name: 'used_at', nullable: true })
  usedAt: Date | null;
}
