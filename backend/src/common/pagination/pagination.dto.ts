import { IsOptional, IsInt, Min, Max, IsString, IsIn, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class PaginationDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Opaque position returned as meta.nextCursor by the previous page (paging=cursor)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  // cursor: keyset paging, stable while new rows arrive. Default is offset paging.
  @ApiPropertyOptional({ enum: ['offset', 'cursor'], default: 'offset' })
  @IsOptional()
  @IsIn(['offset', 'cursor'])
  paging?: 'offset' | 'cursor';
}

export interface CursorResult<T> {
  success: boolean;
  data: T[];
  meta: { limit: number; hasNext: boolean; nextCursor?: string };
}

export function paginateCursor<T>(items: T[], limit: number, nextCursor?: string): CursorResult<T> {
  return { success: true, data: items, meta: { limit, hasNext: !!nextCursor, nextCursor } };
}

// A cursor is a position in the (created_at, id) order. It carries no data a client could usefully edit.
export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString('base64url');
}

export function decodeCursor(cursor: string): { createdAt: Date; id: string } | null {
  try {
    const [iso, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
    const createdAt = new Date(iso);
    if (Number.isNaN(createdAt.getTime()) || !/^[0-9a-f-]{36}$/i.test(id ?? '')) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

export interface PaginatedResult<T> {
  success: boolean;
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
    nextCursor?: string;
  };
}

export function paginate<T>(
  items: T[],
  total: number,
  page: number,
  limit: number,
  nextCursor?: string,
): PaginatedResult<T> {
  return {
    success: true,
    data: items,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNext: page * limit < total,
      hasPrev: page > 1,
      nextCursor,
    },
  };
}
