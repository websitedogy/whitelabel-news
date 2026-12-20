import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { AuditService } from './audit.service.js';
import { ALLOWED_TENANT_PERMISSION_KEYS } from './permission-catalog.js';
import { PermissionService } from './permission.service.js';

interface PendingInvitationRow {
  id: string;
  tenantId: string;
  email: string;
  role: 'OWNER' | 'ADMIN' | 'EDITOR';
  templateId: string | null;
  permissionKeys: string[];
  invitedByUserId: string | null;
  createdAt: Date;
  mobileNumber: string | null;
}

@Injectable()
export class InvitationClaimService {
  constructor(
    private readonly database: DatabaseService,
    private readonly permissionService: PermissionService,
    private readonly auditService: AuditService,
  ) {}

  async acceptPendingInvitationsForVerifiedUser(user: {
    id: string;
    email: string;
    emailVerified: boolean;
    mobileNumber?: string | null;
    status: string;
    deletedAt: Date | null;
  }): Promise<number> {
    if (!user.emailVerified || user.deletedAt || user.status === 'SUSPENDED') {
      return 0;
    }

    const now = new Date();
    const pendingInvites = await this.database.withUserDiscoveryTransaction(
      user.id,
      user.email,
      async (tx) => {
        const result = await tx.query<PendingInvitationRow>({
          text: `SELECT i.id, i."tenantId", i.email, i.role, i."templateId",
              i."permissionKeys", i."invitedByUserId", i."createdAt",
              i."mobileNumber"
            FROM "Invitation" i
            JOIN "Tenant" t ON t.id = i."tenantId"
            WHERE i.status = 'PENDING' AND i."tokenHash" IS NULL
              AND i."expiresAt" > $1 AND t.status = 'ACTIVE'
              AND lower(i.email) = $2
            ORDER BY i."createdAt" ASC`,
          values: [now, user.email.trim().toLowerCase()],
        });
        return result.rows;
      },
    );

    let acceptedCount = 0;

    for (const inv of pendingInvites) {
      if (inv.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
        continue;
      }

      await this.database.withTenantTransaction(inv.tenantId, async (tx) => {
        const membershipResult = await tx.query<{
          id: string;
          status: string;
          mobileNumber: string | null;
        }>({
          text: `INSERT INTO "TenantMembership"
              (id, "tenantId", "userId", role, status, "templateId",
               "mobileNumber", "invitedAt", "acceptedAt", "createdAt", "updatedAt")
            VALUES ($1, $2, $3, $4, 'ACTIVE', $5, $6, $7, $8, NOW(), NOW())
            ON CONFLICT ("tenantId", "userId") DO UPDATE SET
              role = EXCLUDED.role,
              status = 'ACTIVE',
              "templateId" = EXCLUDED."templateId",
              "mobileNumber" = COALESCE(EXCLUDED."mobileNumber", "TenantMembership"."mobileNumber"),
              "acceptedAt" = EXCLUDED."acceptedAt",
              "updatedAt" = NOW()
            WHERE "TenantMembership".status NOT IN ('SUSPENDED', 'REVOKED')
            RETURNING id, status, "mobileNumber"`,
          values: [
            randomUUID(),
            inv.tenantId,
            user.id,
            inv.role,
            inv.templateId,
            inv.mobileNumber ?? user.mobileNumber ?? null,
            inv.createdAt,
            now,
          ],
        });
        const membership = membershipResult.rows[0];
        if (!membership) {
          return;
        }

        if (inv.role === 'EDITOR') {
          const validKeys = inv.permissionKeys.filter((key) =>
            ALLOWED_TENANT_PERMISSION_KEYS.has(key),
          );
          await this.permissionService.replaceMembershipPermissions(
            inv.tenantId,
            membership.id,
            validKeys,
            inv.invitedByUserId ?? user.id,
            tx,
          );
        }

        await tx.query({
          text: `UPDATE "Invitation"
            SET status = 'ACCEPTED', "acceptedAt" = $2
            WHERE id = $1 AND status = 'PENDING'`,
          values: [inv.id, now],
        });

        await this.auditService.recordTenantEvent(
          inv.tenantId,
          {
            actorUserId: user.id,
            action: 'INVITATION_ACCEPTED',
            targetType: 'TenantMembership',
            targetId: membership.id,
            metadata: {
              invitationId: inv.id,
              role: inv.role,
            },
          },
          tx,
        );

        acceptedCount += 1;
      });
    }

    return acceptedCount;
  }
}
