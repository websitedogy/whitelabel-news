import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  HOMEPAGE_LOCALES,
  HOMEPAGE_THEME_IDS,
  HOMEPAGE_WIDGET_TYPES,
  PAGE_BUILDER_WIDGET_TYPES,
  type HomepageWidgetType,
} from '../homepage-layout/homepage-layout.config.js';

export class HomepageWidgetDto {
  @IsString()
  @IsIn(HOMEPAGE_WIDGET_TYPES)
  type!: HomepageWidgetType;

  @IsBoolean()
  enabled!: boolean;
}

export class PageBuilderWidgetDto {
  @IsString()
  @MaxLength(100)
  @Matches(/^[a-zA-Z0-9_-]{1,100}$/)
  id!: string;

  @IsString()
  @IsIn(PAGE_BUILDER_WIDGET_TYPES)
  type!: (typeof PAGE_BUILDER_WIDGET_TYPES)[number];

  @IsObject()
  settings!: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  version?: number;
}

export class PageBuilderColumnDto {
  @IsString()
  @MaxLength(100)
  @Matches(/^[a-zA-Z0-9_-]{1,100}$/)
  id!: string;

  @IsNumber()
  @Min(10)
  @Max(100)
  width!: number;

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => PageBuilderWidgetDto)
  widgets!: PageBuilderWidgetDto[];
}

export class PageBuilderRowDto {
  @IsString()
  @MaxLength(100)
  @Matches(/^[a-zA-Z0-9_-]{1,100}$/)
  id!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => PageBuilderColumnDto)
  columns!: PageBuilderColumnDto[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  gap?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  background?: string | null;
}

export class PageBuilderCanvasDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PageBuilderRowDto)
  rows!: PageBuilderRowDto[];

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  customCss?: string;
}

export class UpdateHomepageLayoutDto {
  @IsString()
  @IsIn(HOMEPAGE_THEME_IDS)
  themeId!: (typeof HOMEPAGE_THEME_IDS)[number];

  @IsString()
  @IsIn(HOMEPAGE_LOCALES)
  locale!: (typeof HOMEPAGE_LOCALES)[number];

  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(240, { each: true })
  @Matches(/\S/, { each: true })
  breakingStories!: string[];

  @IsArray()
  @ArrayMinSize(HOMEPAGE_WIDGET_TYPES.length)
  @ArrayMaxSize(HOMEPAGE_WIDGET_TYPES.length)
  @ArrayUnique((widget: HomepageWidgetDto) => widget.type)
  @ValidateNested({ each: true })
  @Type(() => HomepageWidgetDto)
  widgets!: HomepageWidgetDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => PageBuilderCanvasDto)
  canvas?: PageBuilderCanvasDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => PageBuilderCanvasDto)
  publishedCanvas?: PageBuilderCanvasDto;
}
