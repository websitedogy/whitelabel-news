import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateWebsiteConfigDto {
  @IsOptional()
  @IsObject()
  seo?: Record<string, unknown>;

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

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  addons?: Record<string, unknown>[];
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
