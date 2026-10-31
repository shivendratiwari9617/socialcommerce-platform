import { IsInt, IsISO8601, IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { MAX_AFFILIATE_RATE } from '../affiliate.service';

export class DealDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.5) @Max(1_000_000) dealPrice: number;
  @IsISO8601() endsAt: string;
}

export class ProgrammeDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(MAX_AFFILIATE_RATE) ratePercent: number;
}

export class CreateLinkDto {
  @IsUUID() productId: string;
}

export class LimitQueryDto {
  @IsOptional() @IsInt() @Min(1) @Max(50) limit?: number;
}
