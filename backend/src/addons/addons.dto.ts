import { IsBoolean, IsIn, IsObject, IsOptional } from 'class-validator';
import { ADDON_STATUSES, type AddonStatus } from './addon-registry.js';

export class UpdateTenantAddonDto {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;
}

export class UpdateAddonApprovalDto {
  @IsIn(ADDON_STATUSES)
  status!: AddonStatus;
}
