import { Type } from 'class-transformer';
import {
  ArrayUnique,
  ArrayMaxSize,
  IsBoolean,
  IsArray,
  IsDateString,
  IsInt,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class EditorialAssignmentDto {
  @IsString()
  @IsNotEmpty()
  userId!: string;

  @IsIn(['EDITOR', 'REVIEWER'])
  role!: 'EDITOR' | 'REVIEWER';

  @IsOptional()
  @IsDateString()
  dueAt?: string;
}

export class CreateDraftArticleDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  subtitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100000)
  content?: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  @MaxLength(2048)
  imageUrl?: string;

  @IsOptional()
  @IsBoolean()
  publish?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  categoryIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  tags?: string[];

  @IsOptional()
  @IsString()
  @IsIn(['NEWS', 'ARTICLE', 'OPINION', 'FEATURE'])
  postType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  seoTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  metaDescription?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  focusKeyword?: string;

  @IsOptional()
  @IsBoolean()
  isPillarContent?: boolean;

  @IsOptional()
  @IsString()
  @IsIn(['te', 'en'])
  language?: 'te' | 'en';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  translationGroupId?: string;

  @IsOptional()
  @IsBoolean()
  isBreaking?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  socialTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  socialDescription?: string;

  @IsOptional()
  @IsBoolean()
  noIndex?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  authorIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsString({ each: true })
  relatedArticleIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EditorialAssignmentDto)
  assignments?: EditorialAssignmentDto[];
}

export class UpdateDraftArticleDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  subtitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100000)
  content?: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  @MaxLength(2048)
  imageUrl?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  categoryIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  tags?: string[];

  @IsOptional()
  @IsString()
  @IsIn(['NEWS', 'ARTICLE', 'OPINION', 'FEATURE'])
  postType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  seoTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  metaDescription?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  focusKeyword?: string;

  @IsOptional()
  @IsBoolean()
  isPillarContent?: boolean;

  @IsOptional()
  @IsString()
  @IsIn(['te', 'en'])
  language?: 'te' | 'en';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  translationGroupId?: string;

  @IsOptional()
  @IsBoolean()
  isBreaking?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  socialTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  socialDescription?: string;

  @IsOptional()
  @IsBoolean()
  noIndex?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  authorIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsString({ each: true })
  relatedArticleIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EditorialAssignmentDto)
  assignments?: EditorialAssignmentDto[];
}

export class CreateArticleCategoryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  parentId?: string | null;

  @IsOptional()
  @IsIn(['GENERAL', 'DISTRICT', 'MANDAL', 'VILLAGE'])
  regionLevel?: 'GENERAL' | 'DISTRICT' | 'MANDAL' | 'VILLAGE';
}

export class UpdateArticleCategoryDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  parentId?: string | null;

  @IsOptional()
  @IsIn(['GENERAL', 'DISTRICT', 'MANDAL', 'VILLAGE'])
  regionLevel?: 'GENERAL' | 'DISTRICT' | 'MANDAL' | 'VILLAGE';
}

const MEDIA_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'video/mp4',
  'video/webm',
] as const;

export class CreateMediaUploadDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName!: string;

  @IsIn(MEDIA_TYPES)
  contentType!: (typeof MEDIA_TYPES)[number];

  @IsInt()
  @Min(1)
  @Max(100 * 1024 * 1024)
  fileSize!: number;
}

export class RegisterMediaAssetDto extends CreateMediaUploadDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(600)
  key!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  altText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  caption?: string;
}

export class UpdateMediaAssetDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  altText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  caption?: string;
}

export class ScheduleArticleDto {
  @IsDateString()
  scheduledAt!: string;
}
