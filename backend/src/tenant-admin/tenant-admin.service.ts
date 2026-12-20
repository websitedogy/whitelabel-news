import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../auth/audit.service.js';
import { InvitationDeliveryService } from '../auth/invitation-delivery.service.js';
import {
  ALLOWED_TENANT_PERMISSION_KEYS,
  TENANT_PERMISSION_CATALOG,
} from '../auth/permission-catalog.js';
import { PermissionService } from '../auth/permission.service.js';
import { DatabaseService } from '../database/database.service.js';
import { assertCanInviteEditor } from '../subscriptions/subscription-limits.js';
import type {
  CreateEditorDto,
  CreateRoleTemplateDto,
  UpdateEditorDto,
  UpdateEditorPermissionsDto,
  UpdateRoleTemplateDto,
  UpdateTenantSettingsDto,
} from './tenant-admin.dto.js';

@Injectable()
export class TenantAdminService {
  constructor(
    private readonly database: DatabaseService,
    private readonly permissionService: PermissionService,
    private readonly invitationDeliveryService: InvitationDeliveryService,
    private readonly auditService: AuditService,
  ) {}

  async getOverview(tenantId: string, actorUserId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      await this.permissionService.ensureTenantDefaultTemplates(tenantId, tx);

      const [
        tenantRes,
        activeEditorsRes,
        suspendedEditorsRes,
        pendingInvitesRes,
        templatesCountRes,
        articlesCountRes,
        recentActivityRes,
        connectedDomainRes,
        adminProfileRes,
      ] = await Promise.all([
        tx.query({
          text: `SELECT id, name, slug, "organizationName", "primaryDomain",
              "customDomain", "contactEmail", status
            FROM "Tenant" WHERE id = $1`,
          values: [tenantId],
        }),
        tx.query<{ count: number }>({
          text: `SELECT COUNT(*)::int AS count FROM "TenantMembership"
            WHERE "tenantId" = $1 AND role = 'EDITOR' AND status = 'ACTIVE'`,
          values: [tenantId],
        }),
        tx.query<{ count: number }>({
          text: `SELECT COUNT(*)::int AS count FROM "TenantMembership"
            WHERE "tenantId" = $1 AND role = 'EDITOR' AND status = 'SUSPENDED'`,
          values: [tenantId],
        }),
        tx.query<{ count: number }>({
          text: `SELECT COUNT(*)::int AS count FROM "Invitation"
            WHERE "tenantId" = $1 AND role = 'EDITOR' AND status = 'PENDING'`,
          values: [tenantId],
        }),
        tx.query<{ count: number }>({
          text: `SELECT COUNT(*)::int AS count FROM "RoleTemplate" WHERE "tenantId" = $1`,
          values: [tenantId],
        }),
        tx.query<{ count: number }>({
          text: `SELECT COUNT(*)::int AS count FROM "Article" WHERE "tenantId" = $1`,
          values: [tenantId],
        }),
        tx.query({
          text: `SELECT a.*,
              CASE WHEN u.id IS NOT NULL
                THEN json_build_object('id', u.id, 'email', u.email, 'name', u.name)
                ELSE NULL END AS "actorUser"
            FROM "AuditLog" a
            LEFT JOIN "User" u ON u.id = a."actorUserId"
            WHERE a."tenantId" = $1
            ORDER BY a."createdAt" DESC
            LIMIT 10`,
          values: [tenantId],
        }),
        tx.query({
          text: `SELECT domain, type, "verificationStatus", "sslStatus"
            FROM "TenantDomain"
            WHERE "tenantId" = $1 AND status = 'ACTIVE' AND "isPrimary" = true
            LIMIT 1`,
          values: [tenantId],
        }),
        tx.query({
          text: `SELECT id, name, email, "mobileNumber" FROM "User" WHERE id = $1`,
          values: [actorUserId],
        }),
      ]);

      return {
        tenant: tenantRes.rows[0] ?? null,
        connectedDomain: connectedDomainRes.rows[0] ?? null,
        adminProfile: adminProfileRes.rows[0] ?? null,
        stats: {
          activeEditors: activeEditorsRes.rows[0]?.count ?? 0,
          suspendedEditors: suspendedEditorsRes.rows[0]?.count ?? 0,
          pendingInvites: pendingInvitesRes.rows[0]?.count ?? 0,
          templatesCount: templatesCountRes.rows[0]?.count ?? 0,
          articlesCount: articlesCountRes.rows[0]?.count ?? 0,
        },
        recentActivity: recentActivityRes.rows,
      };
    });
  }

  async listEditors(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      await this.permissionService.ensureTenantDefaultTemplates(tenantId, tx);

      const [membershipsRes, pendingInvitationsRes] = await Promise.all([
        tx.query<{
          id: string;
          userId: string;
          role: string;
          status: string;
          mobileNumber: string | null;
          invitedAt: Date;
          acceptedAt: Date | null;
          createdAt: Date;
          user: {
            id: string;
            email: string;
            name: string | null;
            firstName: string | null;
            lastName: string | null;
            mobileNumber: string | null;
            avatarUrl: string | null;
            emailVerified: boolean;
            lastSignInAt: Date | null;
            status: string;
          };
          template: { id: string; name: string; slug: string } | null;
          permissionKeys: string[];
        }>({
          text: `SELECT m.id, m."userId", m.role, m.status, m."mobileNumber",
              m."invitedAt", m."acceptedAt", m."createdAt",
              json_build_object(
                'id', u.id,
                'email', u.email,
                'name', u.name,
                'firstName', u."firstName",
                'lastName', u."lastName",
                'mobileNumber', u."mobileNumber",
                'avatarUrl', u."avatarUrl",
                'emailVerified', u."emailVerified",
                'lastSignInAt', u."lastSignInAt",
                'status', u.status
              ) AS "user",
              CASE WHEN rt.id IS NOT NULL
                THEN json_build_object('id', rt.id, 'name', rt.name, 'slug', rt.slug)
                ELSE NULL END AS template,
              COALESCE((
                SELECT array_agg(p.key)
                FROM "MembershipPermission" mp
                JOIN "Permission" p ON p.id = mp."permissionId"
                WHERE mp."membershipId" = m.id
              ), ARRAY[]::text[]) AS "permissionKeys"
            FROM "TenantMembership" m
            JOIN "User" u ON u.id = m."userId"
            LEFT JOIN "RoleTemplate" rt ON rt.id = m."templateId"
            WHERE m."tenantId" = $1 AND m.role = 'EDITOR'
            ORDER BY m."createdAt" DESC`,
          values: [tenantId],
        }),
        tx.query<{
          id: string;
          email: string;
          fullName: string | null;
          mobileNumber: string | null;
          avatarUrl: string | null;
          role: string;
          permissionKeys: string[];
          acceptedAt: Date | null;
          createdAt: Date;
          template: { id: string; name: string; slug: string } | null;
        }>({
          text: `SELECT i.id, i.email, i."fullName", i."mobileNumber", i."avatarUrl",
              i.role, i."permissionKeys", i."acceptedAt", i."createdAt",
              CASE WHEN rt.id IS NOT NULL
                THEN json_build_object('id', rt.id, 'name', rt.name, 'slug', rt.slug)
                ELSE NULL END AS template
            FROM "Invitation" i
            LEFT JOIN "RoleTemplate" rt ON rt.id = i."templateId"
            WHERE i."tenantId" = $1 AND i.role = 'EDITOR' AND i.status = 'PENDING'
            ORDER BY i."createdAt" DESC`,
          values: [tenantId],
        }),
      ]);

      const memberships = membershipsRes.rows;
      const pendingInvitations = pendingInvitationsRes.rows;

      const membershipEmails = new Set(
        memberships.map((m) => m.user.email.toLowerCase()),
      );

      const memberRows = memberships.map((m) => ({
        id: m.id,
        kind: 'MEMBERSHIP' as const,
        membershipId: m.id,
        invitationId: null as string | null,
        userId: m.userId,
        email: m.user.email,
        fullName:
          m.user.name ||
          [m.user.firstName, m.user.lastName].filter(Boolean).join(' ') ||
          m.user.email,
        mobileNumber: m.mobileNumber ?? m.user.mobileNumber,
        avatarUrl: m.user.avatarUrl,
        role: m.role,
        status: m.status,
        emailVerified: m.user.emailVerified,
        template: m.template,
        permissions: m.permissionKeys
          .filter((k) => ALLOWED_TENANT_PERMISSION_KEYS.has(k))
          .sort(),
        invitedAt: m.invitedAt,
        acceptedAt: m.acceptedAt,
        lastSignInAt: m.user.lastSignInAt,
        createdAt: m.createdAt,
      }));

      const pendingRows = pendingInvitations
        .filter((inv) => !membershipEmails.has(inv.email.toLowerCase()))
        .map((inv) => ({
          id: inv.id,
          kind: 'INVITATION' as const,
          membershipId: null as string | null,
          invitationId: inv.id,
          userId: null as string | null,
          email: inv.email,
          fullName: inv.fullName ?? inv.email,
          mobileNumber: inv.mobileNumber,
          avatarUrl: inv.avatarUrl,
          role: inv.role,
          status: 'INVITED' as const,
          emailVerified: false,
          template: inv.template,
          permissions: (inv.permissionKeys ?? [])
            .filter((k) => ALLOWED_TENANT_PERMISSION_KEYS.has(k))
            .sort(),
          invitedAt: inv.createdAt,
          acceptedAt: inv.acceptedAt,
          lastSignInAt: null as Date | null,
          createdAt: inv.createdAt,
        }));

      return [...memberRows, ...pendingRows];
    });
  }

  async getEditorDetail(tenantId: string, editorId: string) {
    const editors = await this.listEditors(tenantId);
    const match = editors.find((item) => item.id === editorId);
    if (!match) {
      throw new NotFoundException('Editor record not found in this tenant.');
    }

    const activity = await this.database.withTenantTransaction(
      tenantId,
      async (tx) => {
        const res = await tx.query({
          text: match.userId
            ? `SELECT a.*,
                CASE WHEN u.id IS NOT NULL
                  THEN json_build_object('id', u.id, 'email', u.email, 'name', u.name)
                  ELSE NULL END AS "actorUser"
              FROM "AuditLog" a
              LEFT JOIN "User" u ON u.id = a."actorUserId"
              WHERE a."tenantId" = $1
                AND (a."targetId" = $2 OR a."actorUserId" = $3)
              ORDER BY a."createdAt" DESC
              LIMIT 25`
            : `SELECT a.*,
                CASE WHEN u.id IS NOT NULL
                  THEN json_build_object('id', u.id, 'email', u.email, 'name', u.name)
                  ELSE NULL END AS "actorUser"
              FROM "AuditLog" a
              LEFT JOIN "User" u ON u.id = a."actorUserId"
              WHERE a."tenantId" = $1 AND a."targetId" = $2
              ORDER BY a."createdAt" DESC
              LIMIT 25`,
          values: match.userId
            ? [tenantId, editorId, match.userId]
            : [tenantId, editorId],
        });
        return res.rows;
      },
    );

    return {
      editor: match,
      activity,
    };
  }

  async createEditor(
    tenantId: string,
    actorUserId: string,
    dto: CreateEditorDto,
  ) {
    const email = dto.email.trim().toLowerCase();
    const fullName = dto.fullName.trim();

    if (dto.permissions !== undefined) {
      this.permissionService.validateRequestedPermissions(dto.permissions);
    }

    const [tenantRes, existingUserRes] = await Promise.all([
      this.database.query<{ id: string; name: string; status: string }>({
        text: 'SELECT id, name, status FROM "Tenant" WHERE id = $1',
        values: [tenantId],
      }),
      this.database.query<{
        id: string;
        status: string;
        deletedAt: Date | null;
      }>({
        text: 'SELECT id, status, "deletedAt" FROM "User" WHERE email = $1',
        values: [email],
      }),
    ]);

    const tenant = tenantRes.rows[0];
    if (!tenant || tenant.status === 'SUSPENDED') {
      throw new ForbiddenException('Tenant is not active.');
    }

    const existingUser = existingUserRes.rows[0] ?? null;
    if (
      existingUser &&
      (existingUser.deletedAt || existingUser.status === 'SUSPENDED')
    ) {
      throw new ForbiddenException(
        'Cannot invite a suspended or deactivated platform account.',
      );
    }

    const prepared = await this.database.withTenantTransaction(
      tenantId,
      async (tx) => {
        if (dto.accountStatus !== 'SUSPENDED') {
          await assertCanInviteEditor(tx, tenantId);
        }
        if (existingUser) {
          const existingMemRes = await tx.query<{ status: string }>({
            text: `SELECT status FROM "TenantMembership"
              WHERE "tenantId" = $1 AND "userId" = $2`,
            values: [tenantId, existingUser.id],
          });
          const existingMembership = existingMemRes.rows[0];
          if (
            existingMembership &&
            (existingMembership.status === 'ACTIVE' ||
              existingMembership.status === 'INVITED')
          ) {
            throw new ConflictException(
              'This user is already active or invited in this workspace.',
            );
          }
        }

        const existingInviteRes = await tx.query<{ id: string }>({
          text: `SELECT id FROM "Invitation"
            WHERE "tenantId" = $1 AND email = $2 AND status = 'PENDING'
            LIMIT 1`,
          values: [tenantId, email],
        });
        if (existingInviteRes.rows[0]) {
          throw new ConflictException(
            'A pending invitation already exists for this email in this workspace.',
          );
        }

        const { resolvedTemplateId, permissionKeys } =
          await this.permissionService.resolveTemplatePermissions(
            tenantId,
            dto.templateId,
            dto.permissions,
            tx,
          );

        return { resolvedTemplateId, permissionKeys };
      },
    );

    await this.invitationDeliveryService.sendWorkspaceInvitation({
      email,
      tenantName: tenant.name,
      roleLabel: 'Tenant Editor',
      inviteeName: fullName,
    });

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      if (dto.accountStatus !== 'SUSPENDED') {
        await assertCanInviteEditor(tx, tenantId);
      }
      const targetStatus =
        dto.accountStatus === 'SUSPENDED' ? 'SUSPENDED' : 'INVITED';
      const now = new Date();
      const suspendedAt = targetStatus === 'SUSPENDED' ? now : null;

      let membershipId: string | null = null;
      if (existingUser) {
        const upsertRes = await tx.query<{ id: string }>({
          text: `INSERT INTO "TenantMembership" (
              id, "tenantId", "userId", role, status, "templateId",
              "mobileNumber", "invitedAt", "suspendedAt", "createdAt", "updatedAt"
            ) VALUES (
              $1, $2, $3, 'EDITOR', $4, $5, $6, $7, $8, NOW(), NOW()
            )
            ON CONFLICT ("tenantId", "userId") DO UPDATE SET
              role = 'EDITOR',
              status = EXCLUDED.status,
              "templateId" = EXCLUDED."templateId",
              "mobileNumber" = EXCLUDED."mobileNumber",
              "invitedAt" = EXCLUDED."invitedAt",
              "acceptedAt" = NULL,
              "revokedAt" = NULL,
              "suspendedAt" = EXCLUDED."suspendedAt",
              "updatedAt" = NOW()
            RETURNING id`,
          values: [
            randomUUID(),
            tenantId,
            existingUser.id,
            targetStatus,
            prepared.resolvedTemplateId,
            dto.mobileNumber?.trim() ?? null,
            now,
            suspendedAt,
          ],
        });
        membershipId = upsertRes.rows[0].id;

        await this.permissionService.replaceMembershipPermissions(
          tenantId,
          membershipId,
          prepared.permissionKeys,
          actorUserId,
          tx,
        );
      }

      const invitationId = randomUUID();
      const invRes = await tx.query<{ id: string }>({
        text: `INSERT INTO "Invitation" (
            id, "tenantId", email, "fullName", "mobileNumber", "avatarUrl",
            role, "templateId", "permissionKeys", status, "invitedByUserId",
            "expiresAt", "createdAt", "updatedAt"
          ) VALUES (
            $1, $2, $3, $4, $5, $6, 'EDITOR', $7, $8::text[], $9, $10, $11,
            NOW(), NOW()
          ) RETURNING id`,
        values: [
          invitationId,
          tenantId,
          email,
          fullName,
          dto.mobileNumber?.trim() ?? null,
          dto.avatarUrl?.trim() ?? null,
          prepared.resolvedTemplateId,
          prepared.permissionKeys,
          targetStatus === 'SUSPENDED' ? 'REVOKED' : 'PENDING',
          actorUserId,
          new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        ],
      });
      const invitation = invRes.rows[0];

      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'EDITOR_INVITED',
          targetType: membershipId ? 'TenantMembership' : 'Invitation',
          targetId: membershipId ?? invitation.id,
          metadata: {
            email,
            templateId: prepared.resolvedTemplateId,
            permissions: prepared.permissionKeys,
            status: targetStatus,
          },
        },
        tx,
      );

      return {
        id: membershipId ?? invitation.id,
        kind: membershipId ? 'MEMBERSHIP' : 'INVITATION',
        membershipId,
        invitationId: invitation.id,
        email,
        fullName,
        role: 'EDITOR',
        status: targetStatus,
        templateId: prepared.resolvedTemplateId,
        permissions: prepared.permissionKeys,
      };
    });
  }

  async updateEditorProfile(
    tenantId: string,
    actorUserId: string,
    editorId: string,
    dto: UpdateEditorDto,
  ) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const memRes = await tx.query<{
        id: string;
        role: string;
        mobileNumber: string | null;
        templateId: string | null;
      }>({
        text: `SELECT id, role, "mobileNumber", "templateId"
          FROM "TenantMembership" WHERE id = $1 AND "tenantId" = $2`,
        values: [editorId, tenantId],
      });
      const membership = memRes.rows[0];

      if (membership) {
        if (membership.role !== 'EDITOR') {
          throw new ForbiddenException(
            'Cannot modify administrative membership from editor management.',
          );
        }

        if (dto.templateId !== undefined && dto.templateId !== '') {
          const tplRes = await tx.query({
            text: `SELECT id FROM "RoleTemplate" WHERE id = $1 AND "tenantId" = $2`,
            values: [dto.templateId, tenantId],
          });
          if (!tplRes.rows[0]) {
            throw new BadRequestException(
              'Role template does not belong to this tenant.',
            );
          }
        }

        const nextMobile =
          dto.mobileNumber !== undefined
            ? dto.mobileNumber.trim() || null
            : membership.mobileNumber;
        const nextTemplateId =
          dto.templateId !== undefined
            ? dto.templateId || null
            : membership.templateId;

        const updatedRes = await tx.query<{
          mobileNumber: string | null;
          templateId: string | null;
          [key: string]: unknown;
        }>({
          text: `UPDATE "TenantMembership"
            SET "mobileNumber" = $2, "templateId" = $3, "updatedAt" = NOW()
            WHERE id = $1 RETURNING *`,
          values: [membership.id, nextMobile, nextTemplateId],
        });
        const updatedMembership = updatedRes.rows[0];

        await this.auditService.recordTenantEvent(
          tenantId,
          {
            actorUserId,
            action: 'EDITOR_UPDATED',
            targetType: 'TenantMembership',
            targetId: membership.id,
            metadata: {
              mobileNumber: updatedMembership.mobileNumber,
              templateId: updatedMembership.templateId,
              requestedFullName: dto.fullName?.trim(),
            },
          },
          tx,
        );

        return updatedMembership;
      }

      const invRes = await tx.query<{
        id: string;
        fullName: string | null;
        mobileNumber: string | null;
        avatarUrl: string | null;
        templateId: string | null;
      }>({
        text: `SELECT id, "fullName", "mobileNumber", "avatarUrl", "templateId"
          FROM "Invitation"
          WHERE id = $1 AND "tenantId" = $2 AND role = 'EDITOR'`,
        values: [editorId, tenantId],
      });
      const invitation = invRes.rows[0];
      if (!invitation) {
        throw new NotFoundException('Editor record not found in this tenant.');
      }

      const nextFullName =
        dto.fullName !== undefined
          ? dto.fullName.trim() || invitation.fullName
          : invitation.fullName;
      const nextMobile =
        dto.mobileNumber !== undefined
          ? dto.mobileNumber.trim() || null
          : invitation.mobileNumber;
      const nextAvatar =
        dto.avatarUrl !== undefined
          ? dto.avatarUrl.trim() || null
          : invitation.avatarUrl;
      const nextTemplateId =
        dto.templateId !== undefined
          ? dto.templateId || null
          : invitation.templateId;

      const updatedInvRes = await tx.query({
        text: `UPDATE "Invitation"
          SET "fullName" = $2, "mobileNumber" = $3, "avatarUrl" = $4,
              "templateId" = $5, "updatedAt" = NOW()
          WHERE id = $1 RETURNING *`,
        values: [
          invitation.id,
          nextFullName,
          nextMobile,
          nextAvatar,
          nextTemplateId,
        ],
      });

      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'EDITOR_INVITATION_UPDATED',
          targetType: 'Invitation',
          targetId: invitation.id,
        },
        tx,
      );

      return updatedInvRes.rows[0];
    });
  }

  async updateEditorPermissions(
    tenantId: string,
    actorUserId: string,
    editorId: string,
    dto: UpdateEditorPermissionsDto,
  ) {
    const validatedKeys = this.permissionService.validateRequestedPermissions(
      dto.permissions,
    );

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      let resolvedTemplateId: string | null | undefined;
      if (dto.templateId !== undefined) {
        if (dto.templateId === '') {
          resolvedTemplateId = null;
        } else {
          const tplRes = await tx.query<{ id: string }>({
            text: `SELECT id FROM "RoleTemplate" WHERE id = $1 AND "tenantId" = $2`,
            values: [dto.templateId, tenantId],
          });
          if (!tplRes.rows[0]) {
            throw new BadRequestException(
              'Selected template does not belong to this tenant.',
            );
          }
          resolvedTemplateId = tplRes.rows[0].id;
        }
      }

      const memRes = await tx.query<{
        id: string;
        role: string;
        templateId: string | null;
      }>({
        text: `SELECT id, role, "templateId" FROM "TenantMembership"
          WHERE id = $1 AND "tenantId" = $2`,
        values: [editorId, tenantId],
      });
      const membership = memRes.rows[0];

      if (membership) {
        if (membership.role !== 'EDITOR') {
          throw new ForbiddenException(
            'Cannot assign editor permissions to an administrative membership.',
          );
        }

        if (resolvedTemplateId !== undefined) {
          await tx.query({
            text: `UPDATE "TenantMembership"
              SET "templateId" = $2, "updatedAt" = NOW() WHERE id = $1`,
            values: [membership.id, resolvedTemplateId],
          });
        }

        const stored =
          await this.permissionService.replaceMembershipPermissions(
            tenantId,
            membership.id,
            validatedKeys,
            actorUserId,
            tx,
          );

        await this.auditService.recordTenantEvent(
          tenantId,
          {
            actorUserId,
            action: 'EDITOR_PERMISSIONS_UPDATED',
            targetType: 'TenantMembership',
            targetId: membership.id,
            metadata: { permissions: stored, templateId: resolvedTemplateId },
          },
          tx,
        );

        return {
          id: membership.id,
          permissions: stored,
          templateId: resolvedTemplateId ?? membership.templateId,
        };
      }

      const invRes = await tx.query<{
        id: string;
        templateId: string | null;
      }>({
        text: `SELECT id, "templateId" FROM "Invitation"
          WHERE id = $1 AND "tenantId" = $2 AND role = 'EDITOR'`,
        values: [editorId, tenantId],
      });
      const invitation = invRes.rows[0];
      if (!invitation) {
        throw new NotFoundException('Editor record not found in this tenant.');
      }

      await tx.query({
        text:
          resolvedTemplateId !== undefined
            ? `UPDATE "Invitation"
                SET "permissionKeys" = $2::text[], "templateId" = $3, "updatedAt" = NOW()
                WHERE id = $1`
            : `UPDATE "Invitation"
                SET "permissionKeys" = $2::text[], "updatedAt" = NOW()
                WHERE id = $1`,
        values:
          resolvedTemplateId !== undefined
            ? [invitation.id, validatedKeys, resolvedTemplateId]
            : [invitation.id, validatedKeys],
      });

      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'EDITOR_INVITATION_PERMISSIONS_UPDATED',
          targetType: 'Invitation',
          targetId: invitation.id,
          metadata: { permissions: validatedKeys },
        },
        tx,
      );

      return {
        id: invitation.id,
        permissions: validatedKeys,
        templateId: resolvedTemplateId ?? invitation.templateId,
      };
    });
  }

  async updateEditorStatus(
    tenantId: string,
    actorUserId: string,
    editorId: string,
    action: 'ACTIVATE' | 'SUSPEND' | 'REVOKE',
  ) {
    const result = await this.database.withTenantTransaction(
      tenantId,
      async (tx) => {
        const memRes = await tx.query<{
          id: string;
          role: string;
          status: string;
          acceptedAt: Date | null;
          email: string;
        }>({
          text: `SELECT m.id, m.role, m.status, m."acceptedAt", u.email
            FROM "TenantMembership" m
            JOIN "User" u ON u.id = m."userId"
            WHERE m.id = $1 AND m."tenantId" = $2`,
          values: [editorId, tenantId],
        });
        const membership = memRes.rows[0];

        if (membership) {
          if (membership.role !== 'EDITOR') {
            throw new ForbiddenException(
              'Cannot change status of an administrative membership.',
            );
          }

          if (
            action === 'ACTIVATE' &&
            membership.status === 'INVITED' &&
            !membership.acceptedAt
          ) {
            throw new BadRequestException(
              'Editor must complete invitation verification before activation.',
            );
          }

          const nextStatus =
            action === 'ACTIVATE'
              ? 'ACTIVE'
              : action === 'SUSPEND'
                ? 'SUSPENDED'
                : 'REVOKED';

          const now = new Date();
          const updatedRes = await tx.query<{ id: string; status: string }>({
            text: `UPDATE "TenantMembership"
              SET status = $2, "suspendedAt" = $3, "revokedAt" = $4, "updatedAt" = NOW()
              WHERE id = $1 RETURNING id, status`,
            values: [
              membership.id,
              nextStatus,
              action === 'SUSPEND' ? now : null,
              action === 'REVOKE' ? now : null,
            ],
          });
          const updated = updatedRes.rows[0];

          if (action === 'REVOKE') {
            await tx.query({
              text: `DELETE FROM "MembershipPermission"
                WHERE "tenantId" = $1 AND "membershipId" = $2`,
              values: [tenantId, membership.id],
            });
            await tx.query({
              text: `UPDATE "Invitation"
                SET status = 'REVOKED', "revokedAt" = NOW(), "updatedAt" = NOW()
                WHERE "tenantId" = $1 AND email = $2 AND status = 'PENDING'`,
              values: [tenantId, membership.email.toLowerCase()],
            });
          }

          await this.auditService.recordTenantEvent(
            tenantId,
            {
              actorUserId,
              action: `EDITOR_${action}D`,
              targetType: 'TenantMembership',
              targetId: membership.id,
              metadata: { status: nextStatus },
            },
            tx,
          );

          return { id: updated.id, status: updated.status };
        }

        const invRes = await tx.query<{ id: string }>({
          text: `SELECT id FROM "Invitation"
            WHERE id = $1 AND "tenantId" = $2 AND role = 'EDITOR'`,
          values: [editorId, tenantId],
        });
        const invitation = invRes.rows[0];
        if (!invitation) {
          throw new NotFoundException(
            'Editor record not found in this tenant.',
          );
        }

        if (action === 'ACTIVATE') {
          throw new BadRequestException(
            'Pending invitation cannot be activated manually before the user verifies their email.',
          );
        }

        const updatedInvRes = await tx.query<{ id: string; status: string }>({
          text: `UPDATE "Invitation"
            SET status = 'REVOKED', "revokedAt" = NOW(), "updatedAt" = NOW()
            WHERE id = $1 RETURNING id, status`,
          values: [invitation.id],
        });
        const updatedInv = updatedInvRes.rows[0];

        await this.auditService.recordTenantEvent(
          tenantId,
          {
            actorUserId,
            action: `EDITOR_INVITATION_${action}D`,
            targetType: 'Invitation',
            targetId: invitation.id,
          },
          tx,
        );

        return { id: updatedInv.id, status: updatedInv.status };
      },
    );

    await this.permissionService.invalidateMembershipPermissions(
      tenantId,
      editorId,
    );
    return result;
  }

  async getPermissionCatalog(tenantId: string) {
    const templates = await this.listRoleTemplates(tenantId);
    return {
      permissions: TENANT_PERMISSION_CATALOG,
      templates,
    };
  }

  async listRoleTemplates(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      await this.permissionService.ensureTenantDefaultTemplates(tenantId, tx);

      const res = await tx.query<{
        id: string;
        name: string;
        slug: string;
        description: string | null;
        isSystem: boolean;
        memberCount: number;
        permissionKeys: string[];
      }>({
        text: `SELECT rt.id, rt.name, rt.slug, rt.description, rt."isSystem",
            (SELECT COUNT(*)::int FROM "TenantMembership" m WHERE m."templateId" = rt.id) AS "memberCount",
            COALESCE((
              SELECT array_agg(p.key)
              FROM "RoleTemplatePermission" rtp
              JOIN "Permission" p ON p.id = rtp."permissionId"
              WHERE rtp."templateId" = rt.id
            ), ARRAY[]::text[]) AS "permissionKeys"
          FROM "RoleTemplate" rt
          WHERE rt."tenantId" = $1
          ORDER BY rt."isSystem" DESC, rt.name ASC`,
        values: [tenantId],
      });

      return res.rows.map((tpl) => ({
        id: tpl.id,
        name: tpl.name,
        slug: tpl.slug,
        description: tpl.description,
        isSystem: tpl.isSystem,
        memberCount: tpl.memberCount,
        permissions: tpl.permissionKeys
          .filter((k) => ALLOWED_TENANT_PERMISSION_KEYS.has(k))
          .sort(),
      }));
    });
  }

  async createRoleTemplate(
    tenantId: string,
    actorUserId: string,
    dto: CreateRoleTemplateDto,
  ) {
    await this.permissionService.ensureCatalogSeeded();
    const validKeys = this.permissionService.validateRequestedPermissions(
      dto.permissions,
    );
    const baseSlug = dto.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const slug = `${baseSlug || 'custom'}-${Date.now().toString(36)}`;

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const permsRes = await tx.query<{ id: string; key: string }>({
        text: `SELECT id, key FROM "Permission"
          WHERE key = ANY($1::text[]) AND "isTenantScoped" = true`,
        values: [validKeys],
      });
      const perms = permsRes.rows;

      const templateRes = await tx.query<{
        id: string;
        name: string;
        [key: string]: unknown;
      }>({
        text: `INSERT INTO "RoleTemplate" (
            id, "tenantId", name, slug, description, "isSystem",
            "createdAt", "updatedAt"
          ) VALUES ($1, $2, $3, $4, $5, false, NOW(), NOW())
          RETURNING *`,
        values: [
          randomUUID(),
          tenantId,
          dto.name.trim(),
          slug,
          dto.description?.trim() ?? null,
        ],
      });
      const template = templateRes.rows[0];

      for (const perm of perms) {
        await tx.query({
          text: `INSERT INTO "RoleTemplatePermission" (
              id, "tenantId", "templateId", "permissionId", "createdAt"
            ) VALUES ($1, $2, $3, $4, NOW())`,
          values: [randomUUID(), tenantId, template.id, perm.id],
        });
      }

      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'ROLE_TEMPLATE_CREATED',
          targetType: 'RoleTemplate',
          targetId: template.id,
          metadata: { name: template.name, permissions: validKeys },
        },
        tx,
      );

      return {
        ...template,
        permissions: validKeys,
      };
    });
  }

  async updateRoleTemplate(
    tenantId: string,
    actorUserId: string,
    templateId: string,
    dto: UpdateRoleTemplateDto,
  ) {
    const validKeys =
      dto.permissions !== undefined
        ? this.permissionService.validateRequestedPermissions(dto.permissions)
        : undefined;

    await this.permissionService.ensureCatalogSeeded();

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const existingRes = await tx.query<{
        id: string;
        name: string;
        description: string | null;
      }>({
        text: `SELECT id, name, description FROM "RoleTemplate"
          WHERE id = $1 AND "tenantId" = $2`,
        values: [templateId, tenantId],
      });
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new NotFoundException('Role template not found in this tenant.');
      }

      const nextName = dto.name?.trim() ?? existing.name;
      const nextDescription =
        dto.description !== undefined
          ? dto.description.trim() || null
          : existing.description;

      const updatedRes = await tx.query({
        text: `UPDATE "RoleTemplate"
          SET name = $2, description = $3, "updatedAt" = NOW()
          WHERE id = $1 RETURNING *`,
        values: [templateId, nextName, nextDescription],
      });
      const updated = updatedRes.rows[0];

      if (validKeys !== undefined) {
        await tx.query({
          text: `DELETE FROM "RoleTemplatePermission"
            WHERE "tenantId" = $1 AND "templateId" = $2`,
          values: [tenantId, templateId],
        });
        const permsRes = await tx.query<{ id: string }>({
          text: `SELECT id FROM "Permission"
            WHERE key = ANY($1::text[]) AND "isTenantScoped" = true`,
          values: [validKeys],
        });
        for (const perm of permsRes.rows) {
          await tx.query({
            text: `INSERT INTO "RoleTemplatePermission" (
                id, "tenantId", "templateId", "permissionId", "createdAt"
              ) VALUES ($1, $2, $3, $4, NOW())`,
            values: [randomUUID(), tenantId, templateId, perm.id],
          });
        }
      }

      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'ROLE_TEMPLATE_UPDATED',
          targetType: 'RoleTemplate',
          targetId: templateId,
          metadata: { permissions: validKeys },
        },
        tx,
      );

      return updated;
    });
  }

  async listActivityLogs(tenantId: string, limit = 50) {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const res = await tx.query({
        text: `SELECT a.*,
            CASE WHEN u.id IS NOT NULL
              THEN json_build_object('id', u.id, 'email', u.email, 'name', u.name)
              ELSE NULL END AS "actorUser"
          FROM "AuditLog" a
          LEFT JOIN "User" u ON u.id = a."actorUserId"
          WHERE a."tenantId" = $1
          ORDER BY a."createdAt" DESC
          LIMIT $2`,
        values: [tenantId, safeLimit],
      });
      return res.rows;
    });
  }

  async getTenantSettings(tenantId: string) {
    const res = await this.database.query({
      text: `SELECT id, name, slug, "organizationName", "primaryDomain",
          "customDomain", "contactEmail", "logoUrl", status
        FROM "Tenant" WHERE id = $1`,
      values: [tenantId],
    });
    const tenant = res.rows[0];
    if (!tenant) {
      throw new NotFoundException('Tenant not found.');
    }
    return tenant;
  }

  async assertCustomBrandingEnabled(tenantId: string): Promise<void> {
    const result = await this.database.withTenantTransaction(
      tenantId,
      async (tx) =>
        tx.query<{ customBrandingEnabled: boolean }>({
          text: `SELECT p."customBrandingEnabled"
            FROM "TenantSubscription" s
            JOIN "Plan" p ON p.id = s."planId"
            WHERE s."tenantId" = $1
              AND (
                (s.status IN ('ACTIVE', 'TRIAL')
                  AND s."currentPeriodEnd" > NOW())
                OR (s.status = 'PAST_DUE'
                  AND s."gracePeriodEndsAt" > NOW())
              )
            ORDER BY s."createdAt" DESC LIMIT 1`,
          values: [tenantId],
        }),
    );
    if (result.rows[0]?.customBrandingEnabled !== true) {
      throw new ForbiddenException(
        'Custom branding is not included in the active subscription plan.',
      );
    }
  }

  async updateTenantSettings(
    tenantId: string,
    actorUserId: string,
    dto: UpdateTenantSettingsDto,
  ) {
    if (dto.logoUrl?.trim()) {
      await this.assertCustomBrandingEnabled(tenantId);
    }
    const existingRes = await this.database.query<{
      id: string;
      name: string;
      organizationName: string | null;
      contactEmail: string | null;
      logoUrl: string | null;
    }>({
      text: `SELECT id, name, "organizationName", "contactEmail", "logoUrl"
        FROM "Tenant" WHERE id = $1`,
      values: [tenantId],
    });
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundException('Tenant not found.');
    }

    const nextName = dto.name?.trim() ?? existing.name;
    const nextOrg =
      dto.organizationName !== undefined
        ? dto.organizationName.trim() || null
        : existing.organizationName;
    const nextEmail =
      dto.contactEmail !== undefined
        ? dto.contactEmail.trim().toLowerCase() || null
        : existing.contactEmail;
    const nextLogoUrl =
      dto.logoUrl !== undefined ? dto.logoUrl?.trim() || null : existing.logoUrl;

    const updatedRes = await this.database.query({
      text: `UPDATE "Tenant"
        SET name = $2, "organizationName" = $3, "contactEmail" = $4,
          "logoUrl" = $5, "updatedAt" = NOW()
        WHERE id = $1
        RETURNING id, name, slug, "organizationName", "primaryDomain",
          "customDomain", "contactEmail", "logoUrl", status`,
      values: [tenantId, nextName, nextOrg, nextEmail, nextLogoUrl],
    });
    const updated = updatedRes.rows[0];

    await this.auditService.recordTenantEvent(tenantId, {
      actorUserId,
      action: 'TENANT_SETTINGS_UPDATED',
      targetType: 'Tenant',
      targetId: tenantId,
    });

    return updated;
  }

  async listTenantArticles(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const res = await tx.query({
        text: `SELECT a.*,
            CASE WHEN u.id IS NULL THEN NULL
              ELSE json_build_object('id', u.id, 'name', u.name, 'email', u.email)
            END AS author
          FROM "Article" a
          LEFT JOIN "User" u ON u.id = a."authorId"
          WHERE a."tenantId" = $1
          ORDER BY a."updatedAt" DESC`,
        values: [tenantId],
      });
      return res.rows;
    });
  }
}
