import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
  IsBoolean,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateSeoSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(70)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  socialImageUrl?: string;

  @IsOptional()
  @IsIn(['index,follow', 'noindex,nofollow'])
  robots?: 'index,follow' | 'noindex,nofollow';

  @IsOptional()
  @IsBoolean()
  sitemapEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  @Matches(/^@?[A-Za-z0-9_]{1,15}$/)
  twitterHandle?: string;

  @IsOptional()
  @IsBoolean()
  newsSitemapEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  newsPublicationName?: string;
}

export class UpdateWebsiteConfigDto {
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateSeoSettingsDto)
  seo?: UpdateSeoSettingsDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  menus?: Record<string, unknown>[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  pages?: Record<string, unknown>[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  ads?: Record<string, unknown>[];
}

export class VisualPagePayloadDto {
  @IsString()
  @MaxLength(20)
  @IsIn(['homepage', 'article', 'category', 'static', 'contact', 'about'])
  targetType!: 'homepage' | 'article' | 'category' | 'static' | 'contact' | 'about';

  @IsString()
  @MaxLength(200)
  targetId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsObject()
  draftCanvas!: Record<string, unknown>;
}
