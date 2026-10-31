import {
  Injectable, NotFoundException, ForbiddenException, ConflictException, Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { User } from '../../database/entities/user.entity';
import { Follow, Connection } from '../../database/entities/social.entity';
import { AuditService } from '../../common/audit/audit.service';
import { StorageService } from '../../common/storage/storage.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Follow)
    private readonly followRepo: Repository<Follow>,
    @InjectRepository(Connection)
    private readonly connectionRepo: Repository<Connection>,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  async findById(id: string): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async findByUsername(username: string): Promise<User> {
    const user = await this.userRepo.findOne({ where: { username: username.toLowerCase() } });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /**
   * Attaches relationship + visibility flags so the frontend can gate private content.
   * Tiers for a private account, non-owner viewer: name+avatar only -> full profile info
   * once mutual follow -> posts only once a Connection is accepted.
   */
  async getProfileView(user: User, viewerId: string) {
    const isOwn = user.id === viewerId;
    let isFollowing = false;
    let followsYou = false;
    let connectionStatus: 'none' | 'pending_outgoing' | 'pending_incoming' | 'connected' = 'none';

    if (!isOwn) {
      const [outgoing, incoming, connection] = await Promise.all([
        this.followRepo.findOne({ where: { followerId: viewerId, followingId: user.id } }),
        this.followRepo.findOne({ where: { followerId: user.id, followingId: viewerId } }),
        this.connectionRepo.findOne({
          where: [
            { requesterId: viewerId, recipientId: user.id },
            { requesterId: user.id, recipientId: viewerId },
          ],
        }),
      ]);
      isFollowing = !!outgoing;
      followsYou = !!incoming;

      if (connection?.isAccepted) connectionStatus = 'connected';
      else if (connection?.requesterId === viewerId) connectionStatus = 'pending_outgoing';
      else if (connection) connectionStatus = 'pending_incoming';
    }

    const isMutualFollow = isFollowing && followsYou;
    const canViewProfileInfo = isOwn || !user.isPrivate || isMutualFollow;
    const canViewPosts = isOwn || !user.isPrivate || connectionStatus === 'connected';
    const canRequestConnection = !isOwn && isMutualFollow && connectionStatus === 'none';

    if (!canViewProfileInfo) {
      // Preview-only: just enough to decide whether to follow.
      return {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        isPrivate: user.isPrivate,
        isOwn, isFollowing, followsYou, connectionStatus, canRequestConnection,
        previewOnly: true,
        canViewProfileInfo: false,
        canViewPosts: false,
      };
    }

    return {
      ...user,
      isOwn, isFollowing, followsYou, connectionStatus, canRequestConnection,
      previewOnly: false,
      canViewProfileInfo: true,
      canViewPosts,
    };
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
    actorId: string,
    ipAddress: string,
  ): Promise<User> {
    if (userId !== actorId) throw new ForbiddenException('Cannot edit another user\'s profile');

    const user = await this.findById(userId);
    const before = { ...user };

    if (dto.username !== undefined && dto.username.toLowerCase() !== user.username) {
      const existing = await this.userRepo.findOne({ where: { username: dto.username.toLowerCase() } });
      if (existing) throw new ConflictException('Username is already taken');
    }

    this.applyProfileUpdates(user, dto);
    user.updatedBy = actorId;

    const updated = await this.userRepo.save(user);

    await this.audit.log({
      actorId,
      action: 'UPDATE_PROFILE',
      entityType: 'User',
      entityId: userId,
      beforeState: { displayName: before.displayName, bio: before.bio },
      afterState: { displayName: updated.displayName, bio: updated.bio },
      ipAddress,
    });

    return updated;
  }

  /** Copies only the fields present in the DTO onto the entity, applying field-specific normalization */
  private applyProfileUpdates(user: User, dto: UpdateProfileDto): void {
    const directFields: (keyof UpdateProfileDto)[] = [
      'displayName', 'firstName', 'lastName', 'bio', 'location',
      'websiteUrl', 'phone', 'profileType', 'isPrivate',
    ];
    for (const field of directFields) {
      if (dto[field] !== undefined) (user as any)[field] = dto[field];
    }
    if (dto.username !== undefined) user.username = dto.username.toLowerCase();
    if (dto.dateOfBirth !== undefined) user.dateOfBirth = new Date(dto.dateOfBirth);
  }

  async uploadAvatar(
    userId: string,
    file: Express.Multer.File,
    actorId: string,
    ipAddress: string,
  ): Promise<User> {
    if (userId !== actorId) throw new ForbiddenException();

    const user = await this.findById(userId);
    const { url } = await this.storage.save('users', userId, file.buffer, file.originalname, file.mimetype);

    const before = { avatarUrl: user.avatarUrl };
    user.avatarUrl = url;
    user.updatedBy = actorId;
    await this.userRepo.save(user);

    await this.audit.log({
      actorId, action: 'UPLOAD_AVATAR', entityType: 'User', entityId: userId,
      beforeState: before, afterState: { avatarUrl: url }, ipAddress,
    });

    return user;
  }

  async uploadCover(
    userId: string,
    file: Express.Multer.File,
    actorId: string,
    ipAddress: string,
  ): Promise<User> {
    if (userId !== actorId) throw new ForbiddenException();

    const user = await this.findById(userId);
    const { url } = await this.storage.save('users', userId, file.buffer, file.originalname, file.mimetype);

    user.coverUrl = url;
    user.updatedBy = actorId;
    await this.userRepo.save(user);

    await this.audit.log({
      actorId, action: 'UPLOAD_COVER', entityType: 'User', entityId: userId,
      afterState: { coverUrl: url }, ipAddress,
    });

    return user;
  }

  async getSuggestedUsers(currentUserId: string, limit = 10): Promise<User[]> {
    return this.userRepo
      .createQueryBuilder('u')
      .where('u.id != :id', { id: currentUserId })
      .andWhere('u.status = :status', { status: 'active' })
      .orderBy('u.followers_count', 'DESC')
      .limit(limit)
      .getMany();
  }
}
