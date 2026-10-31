import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

import { User, AccountStatus } from '../../database/entities/user.entity';
import { AuditService } from '../../common/audit/audit.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async register(dto: RegisterDto, ipAddress: string): Promise<{ user: User; tokens: any }> {
    const existingEmail = await this.userRepo.findOne({ where: { email: dto.email } });
    if (existingEmail) throw new ConflictException('Email already registered');

    const existingUsername = await this.userRepo.findOne({ where: { username: dto.username } });
    if (existingUsername) throw new ConflictException('Username already taken');

    const user = this.userRepo.create({
      id: uuidv4(),
      email: dto.email.toLowerCase().trim(),
      username: dto.username.toLowerCase().trim(),
      passwordHash: dto.password, // BeforeInsert hook hashes it
      displayName: dto.displayName || dto.username,
      firstName: dto.firstName ?? null,
      lastName: dto.lastName ?? null,
      profileType: dto.profileType ?? 'personal' as any,
    });

    await this.userRepo.save(user);

    await this.audit.log({
      actorId: user.id,
      action: 'REGISTER',
      entityType: 'User',
      entityId: user.id,
      afterState: { email: user.email, username: user.username },
      ipAddress,
    });

    const tokens = await this.generateTokens(user);
    return { user, tokens };
  }

  async login(dto: LoginDto, ipAddress: string): Promise<{ user: User; tokens: any }> {
    const user = await this.userRepo.findOne({
      where: [{ email: dto.identifier.toLowerCase() }, { username: dto.identifier.toLowerCase() }],
    });

    if (!user || !(await user.validatePassword(dto.password))) {
      await this.audit.log({
        actorId: null,
        action: 'LOGIN_FAILED',
        entityType: 'User',
        metadata: { identifier: dto.identifier },
        ipAddress,
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.status === AccountStatus.SUSPENDED) {
      throw new UnauthorizedException('Account suspended');
    }

    await this.userRepo.update(user.id, { lastLoginAt: new Date() });

    const tokens = await this.generateTokens(user);
    await this.saveRefreshToken(user.id, tokens.refreshToken);

    await this.audit.log({
      actorId: user.id,
      action: 'LOGIN',
      entityType: 'User',
      entityId: user.id,
      ipAddress,
    });

    return { user, tokens };
  }

  async refresh(refreshToken: string, ipAddress: string): Promise<{ tokens: any }> {
    let payload: any;
    try {
      payload = this.jwtService.verify(refreshToken, {
        secret: this.config.get<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.userRepo.findOne({ where: { id: payload.sub } });
    if (!user || !user.refreshTokenHash) throw new UnauthorizedException('Session expired');

    const valid = await bcrypt.compare(refreshToken, user.refreshTokenHash);
    if (!valid) throw new UnauthorizedException('Invalid refresh token');

    const tokens = await this.generateTokens(user);
    await this.saveRefreshToken(user.id, tokens.refreshToken);

    await this.audit.log({
      actorId: user.id,
      action: 'TOKEN_REFRESH',
      entityType: 'User',
      entityId: user.id,
      ipAddress,
    });

    return { tokens };
  }

  async logout(userId: string, ipAddress: string): Promise<void> {
    await this.userRepo.update(userId, { refreshTokenHash: null });
    await this.audit.log({ actorId: userId, action: 'LOGOUT', entityType: 'User', entityId: userId, ipAddress });
  }

  async validateJwtPayload(payload: any): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id: payload.sub } });
    if (!user || user.status === AccountStatus.SUSPENDED) {
      throw new UnauthorizedException();
    }
    return user;
  }

  async handleOAuthLogin(profile: any, provider: string, ipAddress: string): Promise<{ user: User; tokens: any }> {
    let user = await this.userRepo.findOne({ where: { oauthProvider: provider, oauthId: profile.id } });

    if (!user) {
      const emailUser = profile.email
        ? await this.userRepo.findOne({ where: { email: profile.email } })
        : null;

      if (emailUser) {
        await this.userRepo.update(emailUser.id, { oauthProvider: provider, oauthId: profile.id });
        user = Object.assign(emailUser, { oauthProvider: provider, oauthId: profile.id });
      } else {
        const baseUsername = (profile.displayName || profile.email?.split('@')[0] || 'user')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 20);
        const username = `${baseUsername}${Date.now().toString().slice(-6)}`;

        user = this.userRepo.create({
          id: uuidv4(),
          email: profile.email || `${uuidv4()}@oauth.placeholder`,
          username,
          displayName: profile.displayName || username,
          oauthProvider: provider,
          oauthId: profile.id,
          emailVerified: !!profile.email,
          passwordHash: null,
        });
        await this.userRepo.save(user);

        await this.audit.log({
          actorId: user.id,
          action: 'OAUTH_REGISTER',
          entityType: 'User',
          entityId: user.id,
          afterState: { provider, email: user.email },
          ipAddress,
        });
      }
    }

    const finalUser = user!;
    const tokens = await this.generateTokens(finalUser);
    await this.saveRefreshToken(finalUser.id, tokens.refreshToken);
    return { user: finalUser, tokens };
  }

  private async generateTokens(user: User) {
    const payload = { sub: user.id, email: user.email, role: user.role };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload),
      this.jwtService.signAsync(payload, {
        secret: this.config.get<string>('JWT_REFRESH_SECRET'),
        expiresIn: this.config.get<string>('JWT_REFRESH_EXPIRES_IN', '7d'),
      }),
    ]);

    return { accessToken, refreshToken };
  }

  private async saveRefreshToken(userId: string, refreshToken: string) {
    const hash = await bcrypt.hash(refreshToken, 10);
    await this.userRepo.update(userId, { refreshTokenHash: hash });
  }
}
