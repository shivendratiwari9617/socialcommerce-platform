import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class AdminUsersQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(['active', 'suspended', 'pending_verification', 'deactivated']) status?: string;
  @IsOptional() @IsIn(['user', 'business', 'moderator', 'admin']) role?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}

export class SuspendDto {
  @IsString() @Length(5, 500) reason: string;
}

export class RoleDto {
  @IsIn(['user', 'moderator', 'admin']) role: string;
}

export class FlagDto {
  // Read the raw value: implicit conversion would turn any non-empty string into true
  @Transform(({ obj }) => obj.enabled)
  @IsBoolean() enabled: boolean;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

export class AuditQueryDto {
  @IsOptional() @IsString() @MaxLength(60) action?: string;
  @IsOptional() @IsString() @MaxLength(60) entityType?: string;
  @IsOptional() @IsString() @Length(36, 36) actorId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}
