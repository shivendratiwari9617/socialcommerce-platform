import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { Transform } from 'class-transformer';

export class ConsentDto {
  // Read the raw value: implicit conversion would turn any non-empty string into true
  @Transform(({ obj }) => obj.granted)
  @IsBoolean() granted: boolean;
}

export class ReportQueryDto {
  @IsOptional() @IsInt() @Min(7) @Max(365) days?: number;
  @IsOptional() @IsIn(['category', 'city']) groupBy?: 'category' | 'city';
  @IsOptional() @IsIn(['day', 'week', 'month']) interval?: 'day' | 'week' | 'month';
  @IsOptional() @IsString() @MaxLength(64) city?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100) limit?: number;
  @IsOptional() @IsIn(['json', 'csv']) format?: 'json' | 'csv';
}

export class CreateApiKeyDto {
  @IsString() @Length(2, 60) name: string;
}

export class CreateSubscriptionDto {
  @IsIn(['commerce', 'hashtags']) report: 'commerce' | 'hashtags';
  @IsIn(['weekly', 'monthly']) frequency: 'weekly' | 'monthly';
  @IsOptional() @IsIn(['category', 'city']) groupBy?: 'category' | 'city';
}
