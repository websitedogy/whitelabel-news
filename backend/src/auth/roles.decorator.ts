import { SetMetadata } from '@nestjs/common';
import type { TenantRole } from '../database/enums.js';

export const ROLES_KEY = 'tenantRoles';
export const RequireRoles = (...roles: TenantRole[]) =>
  SetMetadata(ROLES_KEY, roles);
