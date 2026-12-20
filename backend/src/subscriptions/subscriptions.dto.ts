import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ListSubscriptionsQueryDto {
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
  @IsEnum([
    'ACTIVE',
    'TRIAL',
    'PAST_DUE',
    'PENDING_PAYMENT',
    'CANCELLED',
    'EXPIRED',
    'SUSPENDED',
  ])
  status?:
    | 'ACTIVE'
    | 'TRIAL'
    | 'PAST_DUE'
    | 'PENDING_PAYMENT'
    | 'CANCELLED'
    | 'EXPIRED'
    | 'SUSPENDED';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  tenantId?: string;
}

export class AssignSubscriptionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  tenantId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  planId!: string;

  @IsEnum(['MONTHLY', 'ANNUAL'])
  billingCycle!: 'MONTHLY' | 'ANNUAL';

  @IsOptional()
  @IsEnum(['ACTIVE', 'TRIAL', 'PAST_DUE', 'CANCELLED', 'EXPIRED', 'SUSPENDED'])
  status?:
    | 'ACTIVE'
    | 'TRIAL'
    | 'PAST_DUE'
    | 'CANCELLED'
    | 'EXPIRED'
    | 'SUSPENDED';

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  trialDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxEditorsOverride?: number;

  @IsOptional()
  @IsInt()
  @Min(100)
  maxStorageMbOverride?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxArticlesOverride?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  reason?: string;
}

export class UpdateSubscriptionDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  planId?: string;

  @IsOptional()
  @IsEnum(['ACTIVE', 'TRIAL', 'PAST_DUE', 'CANCELLED', 'EXPIRED', 'SUSPENDED'])
  status?:
    | 'ACTIVE'
    | 'TRIAL'
    | 'PAST_DUE'
    | 'CANCELLED'
    | 'EXPIRED'
    | 'SUSPENDED';

  @IsOptional()
  @IsEnum(['MONTHLY', 'ANNUAL'])
  billingCycle?: 'MONTHLY' | 'ANNUAL';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(90)
  trialDays?: number;

  @IsOptional()
  @IsBoolean()
  applyNewPlanLimits?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxEditorsOverride?: number;

  @IsOptional()
  @IsInt()
  @Min(100)
  maxStorageMbOverride?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxArticlesOverride?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  reason?: string;
}
