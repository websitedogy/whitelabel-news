import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsFQDN,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { AD_PLACEMENTS } from '../ads/ad-config.js';

export class UpdateTenantAdPolicyDto {
  @IsArray()
  @ArrayUnique()
  @IsIn(AD_PLACEMENTS, { each: true })
  allowedPlacements!: string[];
}

export class CreateTenantDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/, {
    message: 'Slug must be lowercase alphanumeric with hyphens.',
  })
  slug!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  organizationName?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  contactPersonName?: string;

  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @IsOptional()
  @IsEmail()
  adminEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  adminName?: string;

  @ValidateIf((dto: CreateTenantDto) => Boolean(dto.adminPassword || dto.adminEmail))
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(128)
  adminPassword?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  contactPhone?: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  @MaxLength(2048)
  logoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsFQDN({ require_tld: true })
  @IsNotEmpty()
  @MaxLength(253)
  customDomain!: string;

  @IsOptional()
  @IsIn(['CNAME', 'APEX'])
  customDomainRoutingMethod?: 'CNAME' | 'APEX';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  planId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3650)
  trialDays?: number;

  @IsOptional()
  @IsIn(['PENDING_ONBOARDING', 'SUSPENDED'])
  initialStatus?: 'PENDING_ONBOARDING' | 'SUSPENDED';
}

export class UpdateTenantInfoDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  organizationName?: string;

  @IsOptional()
  @IsEmail()
  contactEmail?: string;
}

export class UpdateEntityStatusDto {
  @IsEnum(['ACTIVE', 'SUSPENDED'])
  status!: 'ACTIVE' | 'SUSPENDED';
}

export class CreateTenantAdminDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  tenantId!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  mobileNumber?: string;
}

export class CreateTenantAdminForTenantDto {
  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  mobileNumber?: string;
}

export class UpdateTenantAdminDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  mobileNumber?: string;
}

export class PaginationQueryDto {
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
}

export class ListTenantsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsEnum(['PENDING_ONBOARDING', 'ACTIVE', 'SUSPENDED'])
  status?: 'PENDING_ONBOARDING' | 'ACTIVE' | 'SUSPENDED';

  @IsOptional()
  @IsEnum(['ACTIVE', 'TRIAL', 'PAST_DUE', 'CANCELLED', 'EXPIRED', 'SUSPENDED'])
  subscriptionStatus?:
    | 'ACTIVE'
    | 'TRIAL'
    | 'PAST_DUE'
    | 'CANCELLED'
    | 'EXPIRED'
    | 'SUSPENDED';
}

export class ListUsersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsEnum(['ACTIVE', 'SUSPENDED'])
  status?: 'ACTIVE' | 'SUSPENDED';

  @IsOptional()
  @IsEnum(['NONE', 'PLATFORM_SUPER_ADMIN'])
  platformRole?: 'NONE' | 'PLATFORM_SUPER_ADMIN';
}

export class ListAuditLogsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  action?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  targetType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  tenantId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  actorUserId?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}
