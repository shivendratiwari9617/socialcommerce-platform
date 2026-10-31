import { IsIn, IsISO8601, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class CreateScheduledPostDto {
  @IsString() @MinLength(1) @MaxLength(2200) caption: string;
  @IsOptional() @IsIn(['public', 'followers']) visibility?: string;
  // Omit to save a draft; setting a time schedules the post (Pro)
  @IsOptional() @IsISO8601() scheduledAt?: string;
}

export class UpdateScheduledPostDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(2200) caption?: string;
  @IsOptional() @IsIn(['public', 'followers']) visibility?: string;
  // null turns a scheduled post back into a draft
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsISO8601() scheduledAt?: string | null;
}
