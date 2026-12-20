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

export class ListDomainsQueryDto {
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
  @IsEnum(['PENDING', 'ACTIVE', 'SUSPENDED', 'REMOVED'])
  status?: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REMOVED';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  tenantId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

export class CreateTenantDomainDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  tenantId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  domain!: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @IsOptional()
  @IsEnum(['CNAME', 'APEX'])
  routingMethod?: 'CNAME' | 'APEX';
}

export class UpdateDomainStatusDto {
  @IsEnum(['PENDING', 'ACTIVE', 'SUSPENDED', 'REMOVED'])
  status!: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REMOVED';
}
