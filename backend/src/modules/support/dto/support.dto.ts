import { IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { TICKET_CATEGORIES } from '../../../database/entities/support.entity';

export class CreateTicketDto {
  @IsString() @Length(5, 120) subject: string;
  @IsIn(TICKET_CATEGORIES as unknown as string[]) category: string;
  @IsString() @Length(10, 4000) body: string;
}

export class TicketMessageDto {
  @IsString() @Length(1, 4000) body: string;
}

export class StaffReplyDto {
  @IsString() @Length(1, 4000) body: string;
  @IsOptional() @IsIn(['pending', 'solved']) status?: 'pending' | 'solved';
}

export class StaffListQueryDto {
  @IsOptional() @IsIn(['open', 'pending', 'solved']) status?: string;
  @IsOptional() @IsString() @MaxLength(10) page?: string;
}
