import {
  ArrayMaxSize, IsArray, IsIn, IsInt, IsISO8601, IsNumber, IsObject, IsOptional, IsString, IsUUID,
  Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export const CTA_LABELS = ['Learn more', 'Shop now', 'Sign up', 'Book now', 'Follow', 'View'] as const;

export class TargetingDto {
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(64, { each: true })
  locations?: string[];

  @IsOptional() @IsInt() @Min(13) @Max(100) ageMin?: number;
  @IsOptional() @IsInt() @Min(13) @Max(100) ageMax?: number;

  @IsOptional() @IsArray() @IsIn(['personal', 'creator', 'business'], { each: true })
  profileTypes?: string[];
}

export class CreateCampaignDto {
  @IsString() @MinLength(2) @MaxLength(100) name: string;
  @IsIn(['cpm', 'cpc']) pricingModel: 'cpm' | 'cpc';
  @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.01) @Max(200) bidUsd: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(5) @Max(100000) totalBudgetUsd: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) @Max(100000) dailyBudgetUsd?: number;
  @IsOptional() @IsISO8601() startsAt?: string;
  @IsOptional() @IsISO8601() endsAt?: string;

  @IsString() @MinLength(3) @MaxLength(80) headline: string;
  @IsOptional() @IsString() @MaxLength(300) body?: string;
  @IsIn(CTA_LABELS as unknown as string[]) ctaLabel: string;
  @IsString() @MaxLength(500) destinationUrl: string;
  @IsOptional() @IsUUID() postId?: string;

  @IsOptional() @IsObject() @ValidateNested() @Type(() => TargetingDto) targeting?: TargetingDto;
}

export class UpdateCampaignDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(100) name?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.01) @Max(200) bidUsd?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(5) @Max(100000) totalBudgetUsd?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) @Max(100000) dailyBudgetUsd?: number;
  @IsOptional() @IsISO8601() endsAt?: string;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => TargetingDto) targeting?: TargetingDto;

  // Changing any of these sends the ad back to review
  @IsOptional() @IsString() @MinLength(3) @MaxLength(80) headline?: string;
  @IsOptional() @IsString() @MaxLength(300) body?: string;
  @IsOptional() @IsIn(CTA_LABELS as unknown as string[]) ctaLabel?: string;
  @IsOptional() @IsString() @MaxLength(500) destinationUrl?: string;
}

export class CampaignStatusDto {
  @IsIn(['active', 'paused']) status: 'active' | 'paused';
}

export class TopUpDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(5) @Max(1000) amountUsd: number;
}

export class ReviewDecisionDto {
  @IsIn(['approve', 'reject']) decision: 'approve' | 'reject';
  @IsOptional() @IsString() @MaxLength(255) note?: string;
}
