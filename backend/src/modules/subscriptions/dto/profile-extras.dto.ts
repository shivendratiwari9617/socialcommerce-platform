import {
  ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, IsUrl, MaxLength, MinLength, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export const PROFILE_THEMES = ['default', 'ocean', 'sunset', 'forest', 'midnight', 'rose'] as const;

export class ProfileLinkDto {
  @IsString() @MinLength(1) @MaxLength(40) label: string;
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }) @MaxLength(300) url: string;
}

export class UpdateProfileExtrasDto {
  @IsOptional() @IsIn(PROFILE_THEMES as unknown as string[]) profileTheme?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(8) @ValidateNested({ each: true }) @Type(() => ProfileLinkDto)
  profileLinks?: ProfileLinkDto[];
}
