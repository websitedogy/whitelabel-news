import {
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { PlatformRoles } from '../auth/platform-roles.decorator.js';
import { CurrentAuth } from '../auth/tenant.decorator.js';
import type { AuthContext } from '../auth/tenant.middleware.js';
import { StorageMonitoringService } from './storage-monitoring.service.js';

@PlatformRoles('PLATFORM_SUPER_ADMIN')
@Controller({ path: 'super-admin/storage', version: '1' })
export class StorageMonitoringController {
  constructor(
    private readonly storageMonitoringService: StorageMonitoringService,
  ) {}

  @Get()
  getOverview(@CurrentAuth() auth: AuthContext | undefined) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.storageMonitoringService.getStorageOverview(auth.userId);
  }

  @Post('scan')
  @HttpCode(HttpStatus.OK)
  scanFromR2(@CurrentAuth() auth: AuthContext | undefined) {
    if (!auth) {
      throw new ForbiddenException('Super Admin context required.');
    }
    return this.storageMonitoringService.scanAllTenantsFromR2(auth.userId);
  }
}
