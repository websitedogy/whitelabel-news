import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  HOMEPAGE_LOCALES,
  HOMEPAGE_THEME_IDS,
  HOMEPAGE_WIDGET_TYPES,
  type HomepageWidgetType,
} from '../homepage-layout/homepage-layout.config.js';

export class HomepageWidgetDto {
  @IsString()
  @IsIn(HOMEPAGE_WIDGET_TYPES)
  type!: HomepageWidgetType;

  @IsBoolean()
  enabled!: boolean;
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
}
