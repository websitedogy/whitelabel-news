import { SetMetadata } from '@nestjs/common';

export type PlatformRoleType = 'NONE' | 'PLATFORM_SUPER_ADMIN';

export const PLATFORM_ROLES_KEY = 'platformRoles';

export const PlatformRoles = (...roles: PlatformRoleType[]) =>
  SetMetadata(PLATFORM_ROLES_KEY, roles);
