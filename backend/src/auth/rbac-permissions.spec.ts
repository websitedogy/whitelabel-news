import {
  BadRequestException,
  ForbiddenException,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { DatabaseService } from '../database/database.service.js';
import { AuthGuard } from './auth.guard.js';
import {
  ALLOWED_TENANT_PERMISSION_KEYS,
  normalizeAndValidatePermissionKeys,
  SYSTEM_ROLE_TEMPLATES,
  TENANT_PERMISSION_CATALOG,
} from './permission-catalog.js';
import { PERMISSIONS_KEY } from './permissions.decorator.js';
import { PermissionService } from './permission.service.js';
import {
  PLATFORM_ROLES_KEY,
  type PlatformRoleType,
} from './platform-roles.decorator.js';
import { createAccessToken } from './native-auth-crypto.js';
import { ROLES_KEY } from './roles.decorator.js';
import {
  signTenantContextToken,
  verifyTenantContextToken,
} from './tenant-context-token.js';
import type { AuthenticatedRequest } from './tenant.middleware.js';
import type { TenantRole } from '../database/enums.js';
import type { RedisService } from '../redis/redis.service.js';

function createMockRequest(
  headers: Record<string, string | undefined>,
  overrides: Partial<AuthenticatedRequest> = {},
): AuthenticatedRequest {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined) {
      normalized[k.toLowerCase()] = v;
    }
  }
  return {
    header: (name: string) => normalized[name.toLowerCase()],
    ...overrides,
  } as unknown as AuthenticatedRequest;
}

function createContext(
  request: AuthenticatedRequest,
  meta: {
    platformRoles?: PlatformRoleType[];
    roles?: TenantRole[];
    permissions?: string[];
  } = {},
): ExecutionContext {
  const handler = () => {};
  class TestCtrl {}
  if (meta.platformRoles) {
    Reflect.defineMetadata(PLATFORM_ROLES_KEY, meta.platformRoles, handler);
  }
  if (meta.roles) {
    Reflect.defineMetadata(ROLES_KEY, meta.roles, handler);
  }
  if (meta.permissions) {
    Reflect.defineMetadata(PERMISSIONS_KEY, meta.permissions, handler);
  }
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => handler,
    getClass: () => TestCtrl,
  } as unknown as ExecutionContext;
}

describe('RBAC, Tenant Permissions & Signed Context Unit Security', () => {
  it('enforces the exact 27-key tenant permission catalog and rejects disallowed permissions', () => {
    expect(TENANT_PERMISSION_CATALOG).toHaveLength(27);
    expect(SYSTEM_ROLE_TEMPLATES.map((t) => t.name)).toEqual([
      'Content Writer',
      'Content Editor',
      'Senior Editor',
      'Publishing Editor',
      'Custom Role',
    ]);

    const checked = normalizeAndValidatePermissionKeys([
      'articles.create',
      'articles.publish',
      'platform.super_admin',
      'tenants.delete_all',
    ]);

    expect(checked.valid).toEqual(['articles.create', 'articles.publish']);
    expect(checked.invalid).toEqual([
      'platform.super_admin',
      'tenants.delete_all',
    ]);

    const permissionService = new PermissionService(
      {} as DatabaseService,
      {} as RedisService,
    );
    expect(() =>
      permissionService.validateRequestedPermissions(['platform.super_admin']),
    ).toThrow(BadRequestException);
    expect(ALLOWED_TENANT_PERMISSION_KEYS.has('editors.view')).toBe(true);
  });

  it('signs and verifies tenant context tokens strictly bound to userId and rejects tampered or cross-user tokens', () => {
    const secret = 'test-signing-secret-01';
    const token = signTenantContextToken('tenant_a', 'user_1', secret, 300);

    expect(verifyTenantContextToken(token, 'user_1', secret)).toBe('tenant_a');
    expect(verifyTenantContextToken(token, 'user_2', secret)).toBeNull();
    expect(
      verifyTenantContextToken(`${token}tampered`, 'user_1', secret),
    ).toBeNull();

    const expired = signTenantContextToken('tenant_a', 'user_1', secret, -10);
    expect(verifyTenantContextToken(expired, 'user_1', secret)).toBeNull();
  });

  it('keeps @PlatformRoles separated from tenant roles and enforces @RequirePermissions for editors', async () => {
    const reflector = new Reflector();
    const secret = 'guard-unit-secret';
    const configService = new ConfigService({
      AUTH_ACCESS_TOKEN_SECRET: secret,
      TENANT_CONTEXT_SECRET: secret,
    });

    const databaseQuery = vi.fn(async ({ text, values }: {
      text: string;
      values: string[];
    }) => {
      if (text.includes('FROM "AuthSession"')) {
        const id = values[0];
        return {
          rows: [{
            id,
            userId:
              id === 'sess-super'
                ? 'u_super'
                : id === 'sess-suspended'
                  ? 'u_suspended'
                  : 'u_editor',
            expiresAt: new Date(Date.now() + 60_000),
            revokedAt: null,
          }],
        };
      }
      if (text.includes('FROM "User"')) {
        const id = values[0];
        return {
          rows: [{
            id,
            platformRole:
              id === 'u_super' ? 'PLATFORM_SUPER_ADMIN' : 'NONE',
            status: id === 'u_suspended' ? 'SUSPENDED' : 'ACTIVE',
            deletedAt: null,
          }],
        };
      }
      if (text.includes('FROM "Tenant"')) {
        return { rows: [{ id: 'tenant_1', slug: 'tenant-1' }] };
      }
      return { rows: [] };
    });
    const mockDatabase = {
      query: databaseQuery,
      withTenantTransaction: vi.fn(
        async (_tenantId: string, callback: (tx: unknown) => unknown) =>
          callback({
            query: vi.fn().mockResolvedValue({
              rows: [{
                id: 'mem_editor_1',
                role: 'EDITOR',
                status: 'ACTIVE',
              }],
            }),
          }),
      ),
    } as unknown as DatabaseService;

    const mockPermissionService = {
      getEffectivePermissions: vi.fn(async () => [
        'articles.view',
        'articles.create',
      ]),
    } as unknown as PermissionService;

    const guard = new AuthGuard(
      reflector,
      mockDatabase,
      configService,
      mockPermissionService,
    );
    const token = (userId: string, sessionId: string) =>
      createAccessToken(userId, sessionId, secret);

    // Suspended user denied immediately
    await expect(
      guard.canActivate(
        createContext(
          createMockRequest({
            authorization: `Bearer ${token('u_suspended', 'sess-suspended')}`,
          }),
          { platformRoles: ['PLATFORM_SUPER_ADMIN'] },
        ),
      ),
    ).rejects.toThrow(ForbiddenException);

    // Tenant Editor cannot access Super Admin route
    await expect(
      guard.canActivate(
        createContext(
          createMockRequest({
            authorization: `Bearer ${token('u_editor', 'sess-editor')}`,
          }),
          { platformRoles: ['PLATFORM_SUPER_ADMIN'] },
        ),
      ),
    ).rejects.toThrow(ForbiddenException);

    // Super Admin passes @PlatformRoles without tenant context
    const superReq = createMockRequest({
      authorization: `Bearer ${token('u_super', 'sess-super')}`,
    });
    await expect(
      guard.canActivate(
        createContext(superReq, { platformRoles: ['PLATFORM_SUPER_ADMIN'] }),
      ),
    ).resolves.toBe(true);

    // Signed cookie binds Editor to tenant_1; permitted action succeeds, unpermitted fails 403.
    const validCookie = signTenantContextToken('tenant_1', 'u_editor', secret);
    const allowedReq = createMockRequest({
      authorization: `Bearer ${token('u_editor', 'sess-editor')}`,
      cookie: `wl_tenant_ctx=${encodeURIComponent(validCookie)}`,
    });
    await expect(
      guard.canActivate(
        createContext(allowedReq, {
          roles: ['OWNER', 'ADMIN', 'EDITOR'],
          permissions: ['articles.create'],
        }),
      ),
    ).resolves.toBe(true);

    const deniedReq = createMockRequest({
      authorization: `Bearer ${token('u_editor', 'sess-editor')}`,
      cookie: `wl_tenant_ctx=${encodeURIComponent(validCookie)}`,
    });
    await expect(
      guard.canActivate(
        createContext(deniedReq, {
          roles: ['OWNER', 'ADMIN', 'EDITOR'],
          permissions: ['articles.publish'],
        }),
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
