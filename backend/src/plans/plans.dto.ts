import {
  IsIn,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  ArrayMaxSize,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { AD_PLACEMENTS } from '../ads/ad-config.js';
import { ADDON_IDS } from '../addons/addon-registry.js';

const AVAILABLE_THEME_IDS = ['modern', 'classic', 'magazine'] as const;

export class CreatePlanDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z0-9-]+$/, {
    message: 'Plan slug must be lowercase alphanumeric with hyphens.',
  })
  slug!: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  description?: string;

  @IsInt()
  @Min(0)
  monthlyPrice!: number;

  @IsInt()
  @Min(0)
  annualPrice!: number;

  @IsInt()
  @Min(1)
  maxEditors!: number;

  @IsInt()
  @Min(100)
  maxStorageMb!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxArticles?: number | null;

  @IsOptional()
  @IsBoolean()
  customDomainSupport?: boolean;

  @IsOptional()
  @IsEnum(['BASIC', 'ADVANCED'])
  pageBuilderLevel?: 'BASIC' | 'ADVANCED';

  @IsOptional()
  @IsEnum(['BASIC', 'ADVANCED'])
  analyticsLevel?: 'BASIC' | 'ADVANCED';

  @IsOptional()
  @IsBoolean()
  customBrandingEnabled?: boolean;

  @IsInt()
  @Min(1)
  mediaUploadLimitMb!: number;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  features?: string[];

  @IsOptional()
  @IsEnum(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsIn(ADDON_IDS, { each: true })
  allowedAddonIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(AVAILABLE_THEME_IDS, { each: true })
  allowedThemeIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(AD_PLACEMENTS, { each: true })
  allowedAdPlacements?: string[];
}

export class UpdatePlanDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  monthlyPrice?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  annualPrice?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxEditors?: number;

  @IsOptional()
  @IsInt()
  @Min(100)
  maxStorageMb?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxArticles?: number | null;

  @IsOptional()
  @IsBoolean()
  customDomainSupport?: boolean;

  @IsOptional()
  @IsEnum(['BASIC', 'ADVANCED'])
  pageBuilderLevel?: 'BASIC' | 'ADVANCED';

  @IsOptional()
  @IsEnum(['BASIC', 'ADVANCED'])
  analyticsLevel?: 'BASIC' | 'ADVANCED';

  @IsOptional()
  @IsBoolean()
  customBrandingEnabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  mediaUploadLimitMb?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsIn(ADDON_IDS, { each: true })
  allowedAddonIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  features?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(AVAILABLE_THEME_IDS, { each: true })
  allowedThemeIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(AD_PLACEMENTS, { each: true })
  allowedAdPlacements?: string[];
}

export class UpdatePlanStatusDto {
  @IsEnum(['ACTIVE', 'INACTIVE'])
  status!: 'ACTIVE' | 'INACTIVE';
}
