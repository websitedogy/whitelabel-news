import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'tenantPermissions';

export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
