import { Controller, Get } from '@nestjs/common';
import { PlatformRoles } from '../auth/platform-roles.decorator.js';
import { SystemHealthService } from './system-health.service.js';

@PlatformRoles('PLATFORM_SUPER_ADMIN')
@Controller({ path: 'super-admin/system-health', version: '1' })
export class SystemHealthController {
  constructor(private readonly systemHealthService: SystemHealthService) {}

  @Get()
  getSystemHealth() {
    return this.systemHealthService.getFullSystemHealth();
  }
}
