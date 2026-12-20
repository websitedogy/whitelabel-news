import {
  IsIn,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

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
  @ArrayUnique()
  @IsIn(AVAILABLE_THEME_IDS, { each: true })
  allowedThemeIds?: string[];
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
  @IsInt()
  @Min(1)
  mediaUploadLimitMb?: number;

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
}

export class UpdatePlanStatusDto {
  @IsEnum(['ACTIVE', 'INACTIVE'])
  status!: 'ACTIVE' | 'INACTIVE';
}
