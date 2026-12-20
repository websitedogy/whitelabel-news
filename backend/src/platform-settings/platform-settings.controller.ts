import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
} from '@nestjs/common';
import { PlatformRoles } from '../auth/platform-roles.decorator.js';
import { CurrentAuth } from '../auth/tenant.decorator.js';
import type { AuthContext } from '../auth/tenant.middleware.js';
import { UpdatePlatformSettingsDto } from './platform-settings.dto.js';
import { PlatformSettingsService } from './platform-settings.service.js';

@PlatformRoles('PLATFORM_SUPER_ADMIN')
@Controller({ path: 'super-admin/settings', version: '1' })
export class PlatformSettingsController {
  constructor(
    private readonly settingsService: PlatformSettingsService,
  ) {}

  @Get()
  getSettings(@CurrentAuth() auth: AuthContext | undefined) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.settingsService.getSettings(auth.userId);
  }

  @Patch()
  updateSettings(
    @CurrentAuth() auth: AuthContext | undefined,
    @Body() dto: UpdatePlatformSettingsDto,
  ) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.settingsService.updateSettings(auth.userId, dto);
  }
}
