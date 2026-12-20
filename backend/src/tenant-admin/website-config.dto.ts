import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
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
