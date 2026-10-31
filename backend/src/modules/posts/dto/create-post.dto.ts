import { IsEnum, IsOptional, IsString, IsArray, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { PostType, PostVisibility } from '../../../database/entities/post.entity';

export class CreatePostDto {
  @ApiPropertyOptional({ enum: PostType, default: PostType.TEXT })
  @IsOptional()
  @IsEnum(PostType)
  type?: PostType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2200)
  caption?: string;

  @ApiPropertyOptional({ enum: PostVisibility })
  @IsOptional()
  @IsEnum(PostVisibility)
  visibility?: PostVisibility;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  productId?: string;

  // Sent as a JSON-stringified array in multipart form data
  @ApiPropertyOptional({ type: [String], description: 'Product IDs to show with a Buy button (up to 5)' })
  @IsOptional()
  @Transform(({ value }) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
      try { return JSON.parse(value); } catch { return []; }
    }
    return [];
  })
  @IsArray()
  @IsString({ each: true })
  productIds?: string[];

  // Sent as a JSON-stringified array in multipart form data
  @ApiPropertyOptional({ type: [String], description: 'User IDs to tag — must be accounts the author follows' })
  @IsOptional()
  @Transform(({ value }) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
      try { return JSON.parse(value); } catch { return []; }
    }
    return [];
  })
  @IsArray()
  @IsString({ each: true })
  taggedUserIds?: string[];
}

