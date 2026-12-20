import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdatePlatformSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  platformName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  platformLogoUrl?: string | null;

  @IsOptional()
  @IsEmail()
  supportEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  defaultTimezone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  defaultLanguage?: string;

  @IsOptional()
  @IsBoolean()
  maintenanceMode?: boolean;

  @IsOptional()
  @IsEnum(['INVITE_ONLY', 'OPEN'])
  registrationPolicy?: 'INVITE_ONLY' | 'OPEN';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  defaultPlanId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(90)
  defaultTrialDays?: number;

  @IsOptional()
  @IsBoolean()
  emailNotificationsEnabled?: boolean;
}
