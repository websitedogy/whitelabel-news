import { createHash, randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import type { AuthTokenPurpose, TenantRole } from '../database/enums.js';
import type { QueryResultRow } from 'pg';
import { DatabaseService } from '../database/database.service.js';
import { ResendService } from '../email/resend.service.js';
import { AuditService } from './audit.service.js';
import type {
  PasswordLoginDto,
  RegisterDto,
  RequestPasswordResetDto,
  ResetPasswordDto,
  InvitationTokenDto,
  UpdateProfileDto,
  VerifyEmailCodeDto,
} from './auth.dto.js';
import { InvitationClaimService } from './invitation-claim.service.js';
import { PermissionService } from './permission.service.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  AUTH_SESSION_COOKIE_NAME,
  REFRESH_TOKEN_TTL_MS,
  createAccessToken,
  createEmailCode,
  createRefreshToken,
  hashEmailCode,
  hashPassword,
  hashRefreshToken,
  safeEqualHex,
  verifyPassword,
} from './native-auth-crypto.js';
import {
  readCookieFromRequest,
  signTenantContextToken,
  TENANT_CONTEXT_COOKIE_NAME,
  TENANT_CONTEXT_TTL_SECONDS,
  verifyTenantContextToken,
} from './tenant-context-token.js';
import type {
  AuthContext,
  AuthenticatedRequest,
  AuthorizedTenantContext,
} from './tenant.middleware.js';

export type ResolvedDashboardType =
  | 'PLATFORM_SUPER_ADMIN'
  | 'TENANT_ADMIN'
  | 'TENANT_EDITOR'
  | 'SELECT_TENANT'
  | 'UNPROVISIONED';

interface UserRow extends QueryResultRow {
  id: string;
  email: string;
  passwordHash: string | null;
  firstName: string | null;
  lastName: string | null;
  name: string | null;
  mobileNumber: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  platformRole: 'NONE' | 'PLATFORM_SUPER_ADMIN';
  status: 'ACTIVE' | 'SUSPENDED';
  lastSignInAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};

const USER_COLUMNS = `id, email, "passwordHash", "firstName", "lastName",
  name, "mobileNumber", "avatarUrl", "emailVerified", "platformRole", status,
  "lastSignInAt", "createdAt", "updatedAt", "deletedAt"`;

@Injectable()
export class AuthService {
  constructor(
    private readonly database: DatabaseService,
    private readonly configService: ConfigService,
    private readonly resendService: ResendService,
    private readonly invitationClaimService: InvitationClaimService,
    private readonly permissionService: PermissionService,
    private readonly auditService: AuditService,
  ) {}

  async resolveSessionContext(
    auth: AuthContext,
    request?: Request,
    response?: Response,
  ) {
    const user = await this.findUserById(auth.userId);

    if (!user || user.deletedAt || user.status === 'SUSPENDED') {
      throw new ForbiddenException('User account is unavailable or suspended.');
    }

    await this.invitationClaimService.acceptPendingInvitationsForVerifiedUser(
      user,
    );

    const memberships = await this.database.withUserDiscoveryTransaction(
      user.id,
      user.email,
      async (tx) => {
        const result = await tx.query<{
          id: string;
          role: TenantRole;
          tenantId: string;
          tenantSlug: string;
          tenantName: string;
          organizationName: string | null;
          primaryDomain: string | null;
          customDomain: string | null;
          tenantStatus: string;
        }>({
          text: `SELECT m.id, m.role, m."tenantId",
              t.slug AS "tenantSlug", t.name AS "tenantName",
              t."organizationName", t."primaryDomain", t."customDomain",
              t.status AS "tenantStatus"
            FROM "TenantMembership" m
            JOIN "Tenant" t ON t.id = m."tenantId"
            WHERE m."userId" = $1 AND m.status = 'ACTIVE'
              AND m.role = ANY($2::"TenantRole"[])
              AND (
                t.status = 'ACTIVE'
                OR (t.status = 'PENDING_ONBOARDING' AND m.role IN ('OWNER', 'ADMIN'))
              )
            ORDER BY m."createdAt" ASC`,
          values: [user.id, ['OWNER', 'ADMIN', 'EDITOR']],
        });
        return result.rows;
      },
    );

    for (const membership of memberships) {
      if (membership.role !== 'OWNER' && membership.role !== 'ADMIN') {
        continue;
      }
      const loggedAt = new Date();
      await this.database.withTenantTransaction(
        membership.tenantId,
        async (tx) => {
          const updated = await tx.query<{ id: string }>({
            text: `UPDATE "Tenant" SET "firstAdminLoginAt" = $2,
                "updatedAt" = NOW()
              WHERE id = $1 AND "firstAdminLoginAt" IS NULL
              RETURNING id`,
            values: [membership.tenantId, loggedAt],
          });
          if ((updated.rowCount ?? 0) > 0) {
            await this.auditService.recordTenantEvent(
              membership.tenantId,
              {
                actorUserId: user.id,
                action: 'TENANT_ADMIN_FIRST_LOGIN',
                targetType: 'Tenant',
                targetId: membership.tenantId,
                metadata: { membershipId: membership.id },
              },
              tx,
            );
          }
        },
      );
    }

    const tenantCandidate = (request as AuthenticatedRequest | undefined)
      ?.tenantCandidate;
    if (tenantCandidate && user.platformRole === 'PLATFORM_SUPER_ADMIN') {
      throw new ForbiddenException(
        'Platform Super Admin accounts must sign in from the platform domain.',
      );
    }

    const availableTenants = memberships
      .map((membership) => ({
        membershipId: membership.id,
        tenantId: membership.tenantId,
        tenantSlug: membership.tenantSlug,
        tenantName: membership.tenantName,
        organizationName: membership.organizationName,
        primaryDomain: membership.customDomain ?? membership.primaryDomain,
        role: membership.role,
        dashboardPath:
          membership.role === 'OWNER' || membership.role === 'ADMIN'
            ? '/admin/dashboard'
            : '/editor/dashboard',
      }))
      .filter(
        (tenant) => !tenantCandidate || tenant.tenantId === tenantCandidate.id,
      );

    if (user.platformRole === 'PLATFORM_SUPER_ADMIN') {
      return {
        user: this.dashboardUser(user),
        dashboardType: 'PLATFORM_SUPER_ADMIN' as ResolvedDashboardType,
        redirectTo: '/super-admin/dashboard',
        requiresTenantSelection: false,
        activeTenant: null,
        permissions: [] as string[],
        availableTenants,
      };
    }

    if (availableTenants.length === 0) {
      return {
        user: this.dashboardUser(user),
        dashboardType: 'UNPROVISIONED' as ResolvedDashboardType,
        redirectTo: '/access-denied',
        requiresTenantSelection: false,
        activeTenant: null,
        permissions: [] as string[],
        availableTenants: [],
      };
    }

    if (availableTenants.length === 1) {
      const target = availableTenants[0];
      if (response) {
        this.attachTenantContextCookie(response, target.tenantId, user.id);
      }

      const permissions = await this.permissionService.getEffectivePermissions(
        target.tenantId,
        target.membershipId,
        target.role,
      );
      const dashboardType: ResolvedDashboardType =
        target.role === 'OWNER' || target.role === 'ADMIN'
          ? 'TENANT_ADMIN'
          : 'TENANT_EDITOR';

      return {
        user: this.dashboardUser(user),
        dashboardType,
        redirectTo: target.dashboardPath,
        requiresTenantSelection: false,
        activeTenant: target,
        permissions,
        availableTenants,
      };
    }

    let activeTenant = null as (typeof availableTenants)[number] | null;
    let permissions: string[] = [];

    if (request) {
      const rawCookie = readCookieFromRequest(
        request,
        TENANT_CONTEXT_COOKIE_NAME,
      );
      if (rawCookie) {
        const verifiedTenantId = verifyTenantContextToken(
          rawCookie,
          user.id,
          this.getTenantContextSecret(),
        );
        if (verifiedTenantId) {
          const matched = availableTenants.find(
            (tenant) => tenant.tenantId === verifiedTenantId,
          );
          if (matched) {
            activeTenant = matched;
            permissions =
              await this.permissionService.getEffectivePermissions(
                matched.tenantId,
                matched.membershipId,
                matched.role,
              );
          }
        }
      }
    }

    return {
      user: this.dashboardUser(user),
      dashboardType: 'SELECT_TENANT' as ResolvedDashboardType,
      redirectTo: '/select-tenant',
      requiresTenantSelection: true,
      activeTenant,
      permissions,
      availableTenants,
    };
  }

  async selectTenant(
    auth: AuthContext,
    tenantId: string,
    response?: Response,
    request?: Request,
  ) {
    const tenantCandidate = (request as AuthenticatedRequest | undefined)
      ?.tenantCandidate;
    if (tenantCandidate && tenantCandidate.id !== tenantId) {
      throw new ForbiddenException(
        'Cannot switch to another tenant from a tenant domain.',
      );
    }

    const user = await this.findUserById(auth.userId);

    if (!user || user.deletedAt || user.status === 'SUSPENDED') {
      throw new ForbiddenException('User account is unavailable or suspended.');
    }

    const result = await this.database.withTenantTransaction(
      tenantId,
      async (tx) => {
        const tenantResult = await tx.query<{
          id: string;
          slug: string;
          name: string;
          organizationName: string | null;
          primaryDomain: string | null;
          customDomain: string | null;
          status: string;
        }>({
          text: `SELECT id, slug, name, "organizationName",
              "primaryDomain", "customDomain", status
            FROM "Tenant" WHERE id = $1 AND status IN ('ACTIVE', 'PENDING_ONBOARDING')`,
          values: [tenantId],
        });
        const tenant = tenantResult.rows[0];
        if (!tenant) {
          throw new ForbiddenException('Selected tenant is unavailable.');
        }

        const membershipResult = await tx.query<{
          id: string;
          role: TenantRole;
          status: string;
        }>({
          text: `SELECT id, role, status FROM "TenantMembership"
            WHERE "tenantId" = $1 AND "userId" = $2`,
          values: [tenantId, user.id],
        });
        const membership = membershipResult.rows[0];
        if (
          !membership ||
          membership.status !== 'ACTIVE' ||
          !['OWNER', 'ADMIN', 'EDITOR'].includes(membership.role) ||
          (tenant.status === 'PENDING_ONBOARDING' &&
            !['OWNER', 'ADMIN'].includes(membership.role))
        ) {
          throw new ForbiddenException(
            'User does not have an active administrative or editorial membership in this tenant.',
          );
        }

        await this.auditService.recordTenantEvent(
          tenant.id,
          {
            actorUserId: user.id,
            action: 'TENANT_CONTEXT_SELECTED',
            targetType: 'TenantMembership',
            targetId: membership.id,
            metadata: { role: membership.role },
          },
          tx,
        );

        return { tenant, membership };
      },
    );

    if (response) {
      this.attachTenantContextCookie(response, result.tenant.id, user.id);
    }

    const permissions = await this.permissionService.getEffectivePermissions(
      result.tenant.id,
      result.membership.id,
      result.membership.role,
    );
    const isAdmin =
      result.membership.role === 'OWNER' || result.membership.role === 'ADMIN';
    const redirectTo = isAdmin ? '/admin/dashboard' : '/editor/dashboard';

    return {
      selectedTenant: {
        membershipId: result.membership.id,
        tenantId: result.tenant.id,
        tenantSlug: result.tenant.slug,
        tenantName: result.tenant.name,
        organizationName: result.tenant.organizationName,
        primaryDomain:
          result.tenant.customDomain ?? result.tenant.primaryDomain,
        role: result.membership.role,
        dashboardPath: redirectTo,
      },
      dashboardType: (isAdmin
        ? 'TENANT_ADMIN'
        : 'TENANT_EDITOR') as ResolvedDashboardType,
      redirectTo,
      permissions,
    };
  }

  clearTenantCookie(response: Response): void {
    response.clearCookie(TENANT_CONTEXT_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: this.configService?.get<string>('NODE_ENV') === 'production',
    });
  }

  private attachTenantContextCookie(
    response: Response,
    tenantId: string,
    userId: string,
  ): void {
    const token = signTenantContextToken(
      tenantId,
      userId,
      this.getTenantContextSecret(),
      TENANT_CONTEXT_TTL_SECONDS,
    );

    response.cookie(TENANT_CONTEXT_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: TENANT_CONTEXT_TTL_SECONDS * 1000,
      secure: this.configService?.get<string>('NODE_ENV') === 'production',
    });
  }

  private getTenantContextSecret(): string {
    const configured =
      this.configService?.get<string>('TENANT_CONTEXT_SECRET') ||
      this.configService?.get<string>('AUTH_ACCESS_TOKEN_SECRET');

    if (configured) {
      return configured;
    }

    if (this.configService?.get<string>('NODE_ENV') === 'production') {
      throw new ForbiddenException(
        'TENANT_CONTEXT_SECRET or AUTH_ACCESS_TOKEN_SECRET must be configured in production.',
      );
    }

    return 'dev-tenant-ctx-fallback-secret';
  }

  async getProfile(auth: AuthContext, tenant?: AuthorizedTenantContext) {
    const user = await this.findUserById(auth.userId);

    if (!user || user.deletedAt || user.status === 'SUSPENDED') {
      throw new ForbiddenException('User profile is unavailable.');
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        name: user.name,
        mobileNumber: user.mobileNumber,
        avatarUrl: user.avatarUrl,
        emailVerified: user.emailVerified,
        platformRole: user.platformRole,
        status: user.status,
        lastSignInAt: user.lastSignInAt,
        createdAt: user.createdAt,
      },
      session: { id: auth.sessionId ?? null },
      tenant: tenant ?? null,
    };
  }

  async updateProfile(auth: AuthContext, dto: UpdateProfileDto) {
    const existing = await this.findUserById(auth.userId);
    if (!existing || existing.deletedAt || existing.status === 'SUSPENDED') {
      throw new NotFoundException('User record not found.');
    }

    const firstName =
      dto.firstName !== undefined
        ? dto.firstName.trim() || null
        : existing.firstName;
    const lastName =
      dto.lastName !== undefined
        ? dto.lastName.trim() || null
        : existing.lastName;
    const mobileNumber =
      dto.mobileNumber !== undefined
        ? dto.mobileNumber.trim() || null
        : existing.mobileNumber;
    const name = [firstName, lastName].filter(Boolean).join(' ').trim() || null;

    const result = await this.database.query<{
      id: string;
      email: string;
      firstName: string | null;
      lastName: string | null;
      name: string | null;
      mobileNumber: string | null;
      avatarUrl: string | null;
      emailVerified: boolean;
      updatedAt: Date;
    }>({
      text: `UPDATE "User" SET "firstName" = $2, "lastName" = $3,
          name = $4, "mobileNumber" = $5, "updatedAt" = NOW()
        WHERE id = $1
        RETURNING id, email, "firstName", "lastName", name,
          "mobileNumber", "avatarUrl", "emailVerified", "updatedAt"`,
      values: [existing.id, firstName, lastName, name, mobileNumber],
    });
    return result.rows[0];
  }

  async listSessions(userId: string) {
    const result = await this.database.query<{
      id: string;
      expiresAt: Date;
      revokedAt: Date | null;
      lastUsedAt: Date;
      createdAt: Date;
      userAgent: string | null;
      ipAddress: string | null;
    }>({
      text: `SELECT id, "expiresAt", "revokedAt", "lastUsedAt",
          "createdAt", "userAgent", "ipAddress"
        FROM "AuthSession" WHERE "userId" = $1
        ORDER BY "lastUsedAt" DESC`,
      values: [userId],
    });

    return {
      sessions: result.rows.map((session) => ({
        ...session,
        status:
          session.revokedAt || session.expiresAt <= new Date()
            ? 'revoked'
            : 'active',
      })),
    };
  }

  async revokeSession(userId: string, sessionId: string) {
    const result = await this.database.query({
      text: `UPDATE "AuthSession" SET "revokedAt" = NOW()
        WHERE id = $1 AND "userId" = $2 AND "revokedAt" IS NULL
        RETURNING id`,
      values: [sessionId, userId],
    });
    if (result.rowCount !== 1) {
      throw new ForbiddenException(
        'Cannot revoke a session owned by another user.',
      );
    }
    return { id: sessionId, status: 'revoked' };
  }

  async passwordLogin(
    dto: PasswordLoginDto,
    request: Request,
    response: Response,
  ) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.findUserByEmail(email);
    if (
      !user ||
      !user.passwordHash ||
      !(await verifyPassword(dto.password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid email or password.');
    }
    if (user.deletedAt || user.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'This account has been suspended. Please contact your administrator.',
      );
    }
    if (!user.emailVerified) {
      throw new ForbiddenException(
        'Verify your email address before signing in.',
      );
    }

    await this.database.query({
      text: `UPDATE "User" SET "lastSignInAt" = NOW(), "updatedAt" = NOW()
        WHERE id = $1`,
      values: [user.id],
    });
    await this.invitationClaimService.acceptPendingInvitationsForVerifiedUser(
      user,
    );
    await this.assertUserAllowedForRequestHost(user, request);
    return this.createSession(user.id, request, response);
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.findUserByEmail(email);
    if (
      existing &&
      (existing.passwordHash ||
        existing.emailVerified ||
        existing.deletedAt ||
        existing.status !== 'ACTIVE' ||
        existing.platformRole !== 'NONE')
    ) {
      throw new ConflictException(
        'An account already exists for this email. Use Forgot password to set or reset your password.',
      );
    }

    const firstName = dto.firstName?.trim() || null;
    const lastName = dto.lastName?.trim() || null;
    const name = [firstName, lastName].filter(Boolean).join(' ') || null;
    const passwordHash = await hashPassword(dto.password);
    let user: UserRow;
    if (existing) {
      const result = await this.database.query<UserRow>({
        text: `UPDATE "User" SET "passwordHash" = $2, "firstName" = $3,
            "lastName" = $4, name = $5, "updatedAt" = NOW()
          WHERE id = $1 RETURNING ${USER_COLUMNS}`,
        values: [existing.id, passwordHash, firstName, lastName, name],
      });
      user = result.rows[0];
    } else {
      const result = await this.database.query<UserRow>({
        text: `INSERT INTO "User"
            (id, email, "passwordHash", "firstName", "lastName", name,
             "createdAt", "updatedAt")
          VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
          RETURNING ${USER_COLUMNS}`,
        values: [randomUUID(), email, passwordHash, firstName, lastName, name],
      });
      user = result.rows[0];
    }

    await this.sendAuthCode(user.id, email, 'EMAIL_VERIFICATION');
    return { verificationRequired: true };
  }

  async getInvitationForCurrentUser(auth: AuthContext, rawToken: string) {
    const user = await this.findUserById(auth.userId);
    if (!user || user.deletedAt || user.status !== 'ACTIVE') {
      throw new ForbiddenException('User account is unavailable or suspended.');
    }

    const tokenHash = createHash('sha256')
      .update(rawToken.trim())
      .digest('hex');
    const invitation = await this.database.withUserDiscoveryTransaction(
      user.id,
      user.email,
      async (tx) => {
        const result = await tx.query<{
          id: string;
          email: string;
          fullName: string | null;
          role: TenantRole;
          status: string;
          expiresAt: Date;
          acceptedAt: Date | null;
          tenantId: string;
          tenantName: string;
          tenantSlug: string;
          tenantStatus: string;
        }>({
          text: `SELECT i.id, i.email, i."fullName", i.role, i.status,
              i."expiresAt", i."acceptedAt", t.id AS "tenantId",
              t.name AS "tenantName", t.slug AS "tenantSlug",
              t.status AS "tenantStatus"
            FROM "Invitation" i
            JOIN "Tenant" t ON t.id = i."tenantId"
            WHERE i."tokenHash" = $1 AND lower(i.email) = $2`,
          values: [tokenHash, user.email.trim().toLowerCase()],
        });
        return result.rows[0] ?? null;
      },
    );
    if (!invitation) {
      throw new GoneException(
        'Invitation is invalid or does not belong to this signed-in account.',
      );
    }
    if (invitation.status !== 'PENDING') {
      throw new GoneException(
        invitation.status === 'REVOKED'
          ? 'This invitation has been revoked.'
          : 'This invitation has already been used.',
      );
    }
    if (invitation.expiresAt <= new Date()) {
      throw new GoneException('This invitation has expired.');
    }

    return {
      email: invitation.email,
      fullName: invitation.fullName,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      tenant: {
        id: invitation.tenantId,
        name: invitation.tenantName,
        slug: invitation.tenantSlug,
        status: invitation.tenantStatus,
      },
      emailVerified: user.emailVerified,
    };
  }

  async acceptInvitation(
    auth: AuthContext,
    dto: InvitationTokenDto,
    response?: Response,
  ) {
    const user = await this.findUserById(auth.userId);
    if (!user || user.deletedAt || user.status !== 'ACTIVE') {
      throw new ForbiddenException('User account is unavailable or suspended.');
    }
    if (!user.emailVerified) {
      throw new ForbiddenException(
        'Verify the invited email address before accepting this invitation.',
      );
    }

    const tokenHash = createHash('sha256')
      .update(dto.token.trim())
      .digest('hex');
    const invitation = await this.database.withUserDiscoveryTransaction(
      user.id,
      user.email,
      async (tx) => {
        const result = await tx.query<{
          id: string;
          tenantId: string;
          role: TenantRole;
          templateId: string | null;
          permissionKeys: string[];
          invitedByUserId: string;
          status: string;
          expiresAt: Date;
          tenantStatus: string;
        }>({
          text: `SELECT i.id, i."tenantId", i.role, i."templateId",
              i."permissionKeys", i."invitedByUserId", i.status,
              i."expiresAt", t.status AS "tenantStatus"
            FROM "Invitation" i
            JOIN "Tenant" t ON t.id = i."tenantId"
            WHERE i."tokenHash" = $1 AND lower(i.email) = $2`,
          values: [tokenHash, user.email.trim().toLowerCase()],
        });
        return result.rows[0] ?? null;
      },
    );
    if (!invitation) {
      throw new GoneException(
        'Invitation is invalid or does not belong to this signed-in account.',
      );
    }
    if (invitation.status !== 'PENDING') {
      throw new GoneException('This invitation is no longer available.');
    }

    if (invitation.expiresAt <= new Date()) {
      await this.database.withTenantTransaction(invitation.tenantId, (tx) =>
        tx.query({
          text: `UPDATE "Invitation" SET status = 'EXPIRED', "tokenHash" = NULL,
              "updatedAt" = NOW()
            WHERE id = $1 AND status = 'PENDING'`,
          values: [invitation.id],
        }),
      );
      throw new GoneException('This invitation has expired.');
    }
    if (invitation.tenantStatus !== 'ACTIVE') {
      throw new ForbiddenException(
        'The tenant is not active yet. Contact the platform administrator.',
      );
    }

    const acceptedAt = new Date();
    const membership = await this.database.withTenantTransaction(
      invitation.tenantId,
      async (tx) => {
        const currentResult = await tx.query<{
          id: string;
          tokenHash: string | null;
          status: string;
          expiresAt: Date;
        }>({
          text: `SELECT id, "tokenHash", status, "expiresAt"
            FROM "Invitation" WHERE id = $1 AND "tenantId" = $2
            FOR UPDATE`,
          values: [invitation.id, invitation.tenantId],
        });
        const currentInvitation = currentResult.rows[0];
        if (
          !currentInvitation ||
          currentInvitation.tokenHash !== tokenHash ||
          currentInvitation.status !== 'PENDING' ||
          currentInvitation.expiresAt <= acceptedAt
        ) {
          throw new GoneException('This invitation is no longer available.');
        }

        const membershipResult = await tx.query<{
          id: string;
          role: TenantRole;
          status: string;
        }>({
          text: `INSERT INTO "TenantMembership"
              (id, "tenantId", "userId", role, status, "templateId",
               "invitedAt", "acceptedAt", "createdAt", "updatedAt")
            VALUES ($1, $2, $3, $4, 'ACTIVE', $5, $6, $7, NOW(), NOW())
            ON CONFLICT ("tenantId", "userId") DO UPDATE SET
              role = EXCLUDED.role,
              status = 'ACTIVE',
              "templateId" = EXCLUDED."templateId",
              "invitedAt" = COALESCE("TenantMembership"."invitedAt", EXCLUDED."invitedAt"),
              "acceptedAt" = EXCLUDED."acceptedAt",
              "updatedAt" = NOW()
            WHERE "TenantMembership".status NOT IN ('SUSPENDED', 'REVOKED')
            RETURNING id, role, status`,
          values: [
            randomUUID(),
            invitation.tenantId,
            user.id,
            invitation.role,
            invitation.templateId,
            acceptedAt,
            acceptedAt,
          ],
        });
        const savedMembership = membershipResult.rows[0];
        if (!savedMembership) {
          throw new ForbiddenException(
            'This tenant membership is suspended or revoked.',
          );
        }

        await tx.query({
          text: `UPDATE "Invitation" SET status = 'ACCEPTED',
              "acceptedAt" = $2, "tokenHash" = NULL, "updatedAt" = NOW()
            WHERE id = $1`,
          values: [invitation.id, acceptedAt],
        });
        await this.auditService.recordTenantEvent(
          invitation.tenantId,
          {
            actorUserId: user.id,
            action: 'INVITATION_ACCEPTED',
            targetType: 'TenantMembership',
            targetId: savedMembership.id,
            metadata: {
              invitationId: invitation.id,
              role: invitation.role,
            },
          },
          tx,
        );
        return savedMembership;
      },
    );

    const selected = await this.selectTenant(
      auth,
      invitation.tenantId,
      response,
    );
    return { accepted: true, membershipId: membership.id, ...selected };
  }

  async verifyEmail(
    dto: VerifyEmailCodeDto,
    request: Request,
    response: Response,
  ) {
    const user = await this.findUserByEmail(dto.email.trim().toLowerCase());
    if (!user || user.deletedAt || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid or expired verification code.');
    }
    await this.consumeAuthCode(user.id, 'EMAIL_VERIFICATION', dto.code);
    await this.database.query({
      text: `UPDATE "User" SET "emailVerified" = TRUE,
          "lastSignInAt" = NOW(), "updatedAt" = NOW()
        WHERE id = $1`,
      values: [user.id],
    });
    const verifiedUser = { ...user, emailVerified: true };
    await this.invitationClaimService.acceptPendingInvitationsForVerifiedUser(
      verifiedUser,
    );
    await this.assertUserAllowedForRequestHost(verifiedUser, request);
    return this.createSession(user.id, request, response);
  }

  private async assertUserAllowedForRequestHost(
    user: { id: string; platformRole: 'NONE' | 'PLATFORM_SUPER_ADMIN' },
    request?: Request,
  ): Promise<void> {
    const tenantCandidate = (request as AuthenticatedRequest | undefined)
      ?.tenantCandidate;
    if (!tenantCandidate) {
      return;
    }
    if (user.platformRole === 'PLATFORM_SUPER_ADMIN') {
      throw new ForbiddenException(
        'Platform Super Admin accounts must sign in from the platform domain.',
      );
    }
    const allowed = await this.database.withTenantTransaction(
      tenantCandidate.id,
      async (tx) => {
        const mem = await tx.query<{ id: string }>({
          text: `SELECT id FROM "TenantMembership"
            WHERE "tenantId" = $1 AND "userId" = $2 AND status = 'ACTIVE'
              AND role = ANY($3::"TenantRole"[])`,
          values: [tenantCandidate.id, user.id, ['OWNER', 'ADMIN', 'EDITOR']],
        });
        return Boolean(mem.rows[0]);
      },
    );
    if (!allowed) {
      throw new ForbiddenException(
        'Your account does not belong to this tenant domain.',
      );
    }
  }

  async resendVerificationCode(emailValue: string) {
    const email = emailValue.trim().toLowerCase();
    const user = await this.findUserByEmail(email);
    if (
      user &&
      !user.emailVerified &&
      !user.deletedAt &&
      user.status === 'ACTIVE'
    ) {
      await this.sendAuthCode(user.id, email, 'EMAIL_VERIFICATION');
    }
    return {
      message: 'If the account needs verification, a code has been sent.',
    };
  }

  async requestPasswordReset(dto: RequestPasswordResetDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.findUserByEmail(email);
    if (user && !user.deletedAt && user.status === 'ACTIVE') {
      await this.sendAuthCode(user.id, email, 'PASSWORD_RESET');
    }
    return { message: 'If the account exists, a reset code has been sent.' };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const user = await this.findUserByEmail(dto.email.trim().toLowerCase());
    if (!user || user.deletedAt || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid or expired reset code.');
    }
    await this.consumeAuthCode(user.id, 'PASSWORD_RESET', dto.code);
    const passwordHash = await hashPassword(dto.password);
    const now = new Date();
    await this.database.withUserDiscoveryTransaction(
      user.id,
      user.email,
      async (tx) => {
        await tx.query({
          text: `UPDATE "User" SET "passwordHash" = $2,
              "emailVerified" = TRUE, "updatedAt" = $3 WHERE id = $1`,
          values: [user.id, passwordHash, now],
        });
        await tx.query({
          text: `UPDATE "AuthSession" SET "revokedAt" = $2
            WHERE "userId" = $1 AND "revokedAt" IS NULL`,
          values: [user.id, now],
        });
      },
    );
    return { passwordReset: true };
  }

  async refreshSession(request: Request, response: Response) {
    const refreshToken = readCookieFromRequest(
      request,
      AUTH_SESSION_COOKIE_NAME,
    );
    if (!refreshToken) {
      throw new UnauthorizedException('No active session.');
    }
    const refreshHash = hashRefreshToken(refreshToken);
    const result = await this.database.query<{
      id: string;
      userId: string;
      refreshHash: string;
      expiresAt: Date;
      revokedAt: Date | null;
      userDeletedAt: Date | null;
      userStatus: string;
      userIdValue: string;
      userEmail: string;
      firstName: string | null;
      lastName: string | null;
      name: string | null;
      emailVerified: boolean;
      platformRole: string;
    }>({
      text: `SELECT s.id, s."userId", s."refreshHash", s."expiresAt",
          s."revokedAt", u."deletedAt" AS "userDeletedAt",
          u.status AS "userStatus", u.id AS "userIdValue", u.email AS "userEmail",
          u."firstName", u."lastName", u.name, u."emailVerified",
          u."platformRole"
        FROM "AuthSession" s JOIN "User" u ON u.id = s."userId"
        WHERE s."refreshHash" = $1`,
      values: [refreshHash],
    });
    const session = result.rows[0];
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.userDeletedAt ||
      session.userStatus !== 'ACTIVE'
    ) {
      throw new UnauthorizedException('Session is no longer active.');
    }
    const nextRefreshToken = createRefreshToken();
    const now = new Date();
    const rotated = await this.database.query({
      text: `UPDATE "AuthSession" SET "refreshHash" = $2, "lastUsedAt" = $3
        WHERE id = $1 AND "refreshHash" = $4 AND "revokedAt" IS NULL
          AND "expiresAt" > $3
        RETURNING id`,
      values: [session.id, hashRefreshToken(nextRefreshToken), now, refreshHash],
    });
    if (rotated.rowCount !== 1) {
      throw new UnauthorizedException('Session is no longer active.');
    }
    response.cookie(AUTH_SESSION_COOKIE_NAME, nextRefreshToken, {
      ...this.sessionCookieOptions(),
      maxAge: Math.max(0, session.expiresAt.getTime() - Date.now()),
    });
    return {
      accessToken: this.issueAccessToken(session.userId, session.id),
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: this.publicUser({
        id: session.userIdValue,
        email: session.userEmail,
        firstName: session.firstName,
        lastName: session.lastName,
        name: session.name,
        emailVerified: session.emailVerified,
        platformRole: session.platformRole,
      }),
    };
  }

  async logout(request: Request, response: Response) {
    const refreshToken = readCookieFromRequest(
      request,
      AUTH_SESSION_COOKIE_NAME,
    );
    if (refreshToken) {
      await this.database.query({
        text: `UPDATE "AuthSession" SET "revokedAt" = NOW()
          WHERE "refreshHash" = $1 AND "revokedAt" IS NULL`,
        values: [hashRefreshToken(refreshToken)],
      });
    }
    response.clearCookie(AUTH_SESSION_COOKIE_NAME, this.sessionCookieOptions());
    this.clearTenantCookie(response);
    return { signedOut: true };
  }

  private async createSession(
    userId: string,
    request: Request,
    response: Response,
  ) {
    const refreshToken = createRefreshToken();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
    const sessionId = randomUUID();
    await this.database.query({
      text: `INSERT INTO "AuthSession"
          (id, "userId", "refreshHash", "expiresAt", "lastUsedAt",
           "createdAt", "userAgent", "ipAddress")
        VALUES ($1, $2, $3, $4, NOW(), NOW(), $5, $6)`,
      values: [
        sessionId,
        userId,
        hashRefreshToken(refreshToken),
        expiresAt,
        request.header('user-agent')?.slice(0, 512) ?? null,
        request.ip ?? null,
      ],
    });
    response.cookie(AUTH_SESSION_COOKIE_NAME, refreshToken, {
      ...this.sessionCookieOptions(),
      maxAge: REFRESH_TOKEN_TTL_MS,
    });
    const user = await this.findUserById(userId);
    if (!user) {
      throw new NotFoundException('User record not found.');
    }
    return {
      accessToken: this.issueAccessToken(userId, sessionId),
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: this.publicUser(user),
    };
  }

  private publicUser(user: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    name: string | null;
    emailVerified: boolean;
    platformRole: string;
  }) {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      name: user.name,
      emailVerified: user.emailVerified,
      platformRole: user.platformRole,
    };
  }

  private dashboardUser(user: UserRow) {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: user.avatarUrl,
      platformRole: user.platformRole,
      status: user.status,
    };
  }

  private sessionCookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      path: '/api/v1/auth',
      secure: this.configService.get<string>('NODE_ENV') === 'production',
    };
  }

  private issueAccessToken(userId: string, sessionId: string): string {
    return createAccessToken(userId, sessionId, this.getAuthSecret());
  }

  private getAuthSecret(): string {
    const secret = this.configService.get<string>('AUTH_ACCESS_TOKEN_SECRET');
    if (secret) {
      return secret;
    }
    if (this.configService.get<string>('NODE_ENV') === 'production') {
      throw new ServiceUnavailableException(
        'AUTH_ACCESS_TOKEN_SECRET must be configured in production.',
      );
    }
    return 'whitelabel-local-auth-secret-change-in-production';
  }

  private getAuthCodeSecret(): string {
    const secret = this.configService.get<string>('AUTH_TOKEN_SECRET');
    if (secret) {
      return secret;
    }
    if (this.configService.get<string>('NODE_ENV') === 'production') {
      throw new ServiceUnavailableException(
        'AUTH_TOKEN_SECRET must be configured in production.',
      );
    }
    return this.getAuthSecret();
  }

  private async sendAuthCode(
    userId: string,
    email: string,
    purpose: AuthTokenPurpose,
  ) {
    if (!this.resendService.client) {
      throw new ServiceUnavailableException(
        'Email delivery is not configured.',
      );
    }
    const code = createEmailCode();
    const now = new Date();
    const tokenHash = hashEmailCode(
      userId,
      purpose,
      code,
      this.getAuthCodeSecret(),
    );
    await this.database.withUserDiscoveryTransaction(
      userId,
      email,
      async (tx) => {
        await tx.query({
          text: `UPDATE "AuthToken" SET "consumedAt" = $3
            WHERE "userId" = $1 AND purpose = $2 AND "consumedAt" IS NULL`,
          values: [userId, purpose, now],
        });
        await tx.query({
          text: `INSERT INTO "AuthToken"
              (id, "userId", purpose, "tokenHash", "expiresAt",
               "attemptCount", "createdAt")
            VALUES ($1, $2, $3, $4, $5, 0, $6)`,
          values: [
            randomUUID(),
            userId,
            purpose,
            tokenHash,
            new Date(now.getTime() + 15 * 60 * 1000),
            now,
          ],
        });
      },
    );
    const subject =
      purpose === 'EMAIL_VERIFICATION'
        ? 'Verify your White-Label News account'
        : 'Reset your White-Label News password';
    const result = await this.resendService.client.emails.send({
      from: this.resendService.defaultFrom,
      to: [email],
      subject,
      html: `<p>Your verification code is <strong>${code}</strong>.</p><p>It expires in 15 minutes. If you did not request this, you can ignore this email.</p>`,
    });
    if (result.error) {
      throw new ServiceUnavailableException(
        'Unable to deliver authentication email.',
      );
    }
  }

  private async consumeAuthCode(
    userId: string,
    purpose: AuthTokenPurpose,
    code: string,
  ) {
    const tokenResult = await this.database.query<{
      id: string;
      tokenHash: string;
      attemptCount: number;
    }>({
      text: `SELECT id, "tokenHash", "attemptCount" FROM "AuthToken"
        WHERE "userId" = $1 AND purpose = $2 AND "consumedAt" IS NULL
          AND "expiresAt" > NOW() AND "attemptCount" < 5
        ORDER BY "createdAt" DESC LIMIT 1`,
      values: [userId, purpose],
    });
    const token = tokenResult.rows[0];
    if (!token) {
      throw new UnauthorizedException('Invalid or expired verification code.');
    }
    const isValid = safeEqualHex(
      token.tokenHash,
      hashEmailCode(userId, purpose, code.trim(), this.getAuthCodeSecret()),
    );
    const consumed = await this.database.query({
      text: isValid
        ? `UPDATE "AuthToken" SET "consumedAt" = NOW()
            WHERE id = $1 AND "consumedAt" IS NULL AND "attemptCount" < 5
            RETURNING id`
        : `UPDATE "AuthToken" SET "attemptCount" = "attemptCount" + 1
            WHERE id = $1 AND "consumedAt" IS NULL AND "attemptCount" < 5
            RETURNING id`,
      values: [token.id],
    });
    if (consumed.rowCount !== 1 || !isValid) {
      throw new UnauthorizedException('Invalid or expired verification code.');
    }
  }

  private async findUserById(userId: string): Promise<UserRow | null> {
    const result = await this.database.query<UserRow>({
      text: `SELECT ${USER_COLUMNS} FROM "User" WHERE id = $1`,
      values: [userId],
    });
    return result.rows[0] ?? null;
  }

  private async findUserByEmail(email: string): Promise<UserRow | null> {
    const result = await this.database.query<UserRow>({
      text: `SELECT ${USER_COLUMNS} FROM "User" WHERE email = $1`,
      values: [email],
    });
    return result.rows[0] ?? null;
  }
}
