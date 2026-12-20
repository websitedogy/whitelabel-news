import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ListTransactionsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;

  @IsOptional()
  @IsEnum(['PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED'])
  status?: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  tenantId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

export class SyncRazorpayPaymentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  razorpayPaymentId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  tenantId!: string;
}
