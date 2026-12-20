import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { DatabaseService } from '../database/database.service.js';
import type { TenantRole } from '../database/enums.js';
import { PermissionService } from './permission.service.js';
import { PERMISSIONS_KEY } from './permissions.decorator.js';
import {
  PLATFORM_ROLES_KEY,
  type PlatformRoleType,
} from './platform-roles.decorator.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { ROLES_KEY } from './roles.decorator.js';
import {
  readCookieFromRequest,
  TENANT_CONTEXT_COOKIE_NAME,
  verifyTenantContextToken,
} from './tenant-context-token.js';
import {
  assertNoSpoofedTenantHeaders,
  type AuthenticatedRequest,
} from './tenant.middleware.js';
import { USER_SCOPE_ONLY_KEY } from './user-scope.decorator.js';
import { verifyAccessToken } from './native-auth-crypto.js';

const DEVELOPMENT_AUTH_SECRET =
  'whitelabel-local-auth-secret-change-in-production';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly database: DatabaseService,
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly permissionService?: PermissionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    assertNoSpoofedTenantHeaders(request);

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      if (request.tenantCandidate) {
        request.tenant = {
          id: request.tenantCandidate.id,
          slug: request.tenantCandidate.slug,
          host: request.tenantCandidate.host,
          role: null,
          isPublicCandidate: true,
        };
      }
      return true;
    }

    const authorization = request.header('authorization');
    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing Bearer token.');
    }

    const token = authorization.slice(7).trim();
    const payload = verifyAccessToken(token, this.getAuthSecret());
    if (!payload) {
      throw new UnauthorizedException('Invalid or expired session token.');
    }

    const sessionResult = await this.database.query<{
      id: string;
      userId: string;
      expiresAt: Date;
      revokedAt: Date | null;
    }>({
      text: `SELECT id, "userId", "expiresAt", "revokedAt"
        FROM "AuthSession" WHERE id = $1`,
      values: [payload.sid],
    });
    const session = sessionResult.rows[0];
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt ||
      session.expiresAt <= new Date()
    ) {
      throw new UnauthorizedException('Session is no longer active.');
    }

    const userResult = await this.database.query<{
      id: string;
      platformRole: 'NONE' | 'PLATFORM_SUPER_ADMIN' | null;
      status: string;
      deletedAt: Date | null;
    }>({
      text: `SELECT id, "platformRole", status, "deletedAt"
        FROM "User" WHERE id = $1`,
      values: [payload.sub],
    });
    const user = userResult.rows[0];
    if (!user || user.deletedAt || user.status !== 'ACTIVE') {
      throw new ForbiddenException('User account is deactivated or suspended.');
    }

    const requiredPlatformRoles = this.reflector.getAllAndOverride<
      PlatformRoleType[] | undefined
    >(PLATFORM_ROLES_KEY, [context.getHandler(), context.getClass()]);

    if (requiredPlatformRoles?.length) {
      const userPlatformRole = user.platformRole ?? 'NONE';
      if (!requiredPlatformRoles.includes(userPlatformRole)) {
        throw new ForbiddenException(
          'Insufficient platform privileges for this operation.',
        );
      }
      request.auth = {
        userId: user.id,
        platformRole: userPlatformRole,
        permissions: [],
        sessionId: session.id,
      };
      return true;
    }

    const isUserScopeOnly = this.reflector.getAllAndOverride<boolean>(
      USER_SCOPE_ONLY_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isUserScopeOnly) {
      request.auth = {
        userId: user.id,
        platformRole: user.platformRole ?? 'NONE',
        permissions: [],
        sessionId: session.id,
      };
      return true;
    }

    const targetTenant = await this.resolveAuthorizedTargetTenant(
      request,
      user.id,
    );
    const membership = await this.database.withTenantTransaction(
      targetTenant.id,
      async (tx) => {
        const result = await tx.query<{
          id: string;
          role: TenantRole;
          status: string;
        }>({
          text: `SELECT id, role, status FROM "TenantMembership"
            WHERE "tenantId" = $1 AND "userId" = $2`,
          values: [targetTenant.id, user.id],
        });
        return result.rows[0] ?? null;
      },
    );

    if (!membership || membership.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'User does not have an active membership for this tenant.',
      );
    }

    if (
      'status' in targetTenant &&
      targetTenant.status === 'PENDING_ONBOARDING' &&
      !['OWNER', 'ADMIN'].includes(membership.role)
    ) {
      throw new ForbiddenException(
        'Tenant onboarding is pending domain verification.',
      );
    }

    const requiredRoles = this.reflector.getAllAndOverride<
      TenantRole[] | undefined
    >(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (requiredRoles?.length && !requiredRoles.includes(membership.role)) {
      throw new ForbiddenException(
        'Insufficient role permissions for this tenant operation.',
      );
    }

    const effectivePermissions = this.permissionService
      ? await this.permissionService.getEffectivePermissions(
          targetTenant.id,
          membership.id,
          membership.role,
        )
      : [];
    const requiredPermissions = this.reflector.getAllAndOverride<
      string[] | undefined
    >(PERMISSIONS_KEY, [context.getHandler(), context.getClass()]);

    if (
      requiredPermissions?.length &&
      membership.role !== 'OWNER' &&
      membership.role !== 'ADMIN'
    ) {
      const permissionSet = new Set(effectivePermissions);
      if (requiredPermissions.some((key) => !permissionSet.has(key))) {
        throw new ForbiddenException(
          'Missing required tenant permission for this action.',
        );
      }
    }

    request.auth = {
      userId: user.id,
      platformRole: user.platformRole ?? 'NONE',
      membershipId: membership.id,
      permissions: effectivePermissions,
      sessionId: session.id,
    };
    request.tenant = {
      id: targetTenant.id,
      slug: targetTenant.slug,
      host: request.tenantCandidate?.host ?? null,
      role: membership.role,
      isPublicCandidate: false,
    };
    return true;
  }

  private getAuthSecret(): string {
    const configured = this.configService?.get<string>(
      'AUTH_ACCESS_TOKEN_SECRET',
    );
    if (configured) {
      return configured;
    }
    if (this.configService?.get<string>('NODE_ENV') === 'production') {
      throw new UnauthorizedException(
        'AUTH_ACCESS_TOKEN_SECRET is not configured.',
      );
    }
    return DEVELOPMENT_AUTH_SECRET;
  }

  private async resolveAuthorizedTargetTenant(
    request: AuthenticatedRequest,
    userId: string,
  ) {
    if (request.tenantCandidate) {
      return request.tenantCandidate;
    }

    const rawContextCookie = readCookieFromRequest(
      request,
      TENANT_CONTEXT_COOKIE_NAME,
    );
    if (rawContextCookie) {
      const selectedTenantId = verifyTenantContextToken(
        rawContextCookie,
        userId,
        this.getTenantContextSecret(),
      );
      if (selectedTenantId) {
        const selectedTenant = await this.database.query<{
          id: string;
          slug: string;
          status: string;
        }>({
          text: `SELECT id, slug, status FROM "Tenant"
            WHERE id = $1 AND status IN ('ACTIVE', 'PENDING_ONBOARDING')`,
          values: [selectedTenantId],
        });
        if (selectedTenant.rows[0]) {
          return selectedTenant.rows[0];
        }
      }
    }

    throw new ForbiddenException(
      'Verified tenant host or signed tenant context is required.',
    );
  }

  private getTenantContextSecret(): string {
    return (
      this.configService?.get<string>('TENANT_CONTEXT_SECRET') ||
      this.getAuthSecret()
    );
  }
}
