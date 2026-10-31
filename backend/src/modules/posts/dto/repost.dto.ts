import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class RepostDto {
  @ApiPropertyOptional({ description: 'Optional thoughts added on top of the original post' })
  @IsOptional()
  @IsString()
  @MaxLength(2200)
  caption?: string;
}
