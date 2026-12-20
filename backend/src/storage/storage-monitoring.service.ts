import {
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../auth/audit.service.js';
import { DatabaseService } from '../database/database.service.js';
import { R2Service } from './r2.service.js';

@Injectable()
export class StorageMonitoringService {
  constructor(
    private readonly database: DatabaseService,
    private readonly r2Service: R2Service,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  async getStorageOverview(actorUserId: string) {
    const r2Configured = Boolean(
      this.r2Service.client && this.r2Service.bucketName,
    );

    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const result = await tx.query({
        text: `SELECT t.id, t.name, t.slug, t.status,
          sub."effectiveMaxStorageMb", sub."planName",
          snap."usedBytes", snap."objectCount", snap."recordedAt"
          FROM "Tenant" t
          LEFT JOIN LATERAL (
            SELECT s."effectiveMaxStorageMb", p.name AS "planName"
            FROM "TenantSubscription" s
            JOIN "Plan" p ON p.id = s."planId"
            WHERE s."tenantId" = t.id
            ORDER BY s."createdAt" DESC LIMIT 1
          ) sub ON TRUE
          LEFT JOIN LATERAL (
            SELECT "usedBytes", "objectCount", "recordedAt"
            FROM "StorageUsageSnapshot"
            WHERE "tenantId" = t.id
            ORDER BY "recordedAt" DESC LIMIT 1
          ) snap ON TRUE
          ORDER BY t.name ASC`,
      });

      let totalUsedBytes = 0;
      let totalObjects = 0;

      const tenantRows = result.rows.map((tenant) => {
        const quotaMb = tenant.effectiveMaxStorageMb ?? 5120;
        const quotaBytes = quotaMb * 1024 * 1024;
        const usedBytes = tenant.usedBytes ?? 0;
        const objectCount = tenant.objectCount ?? 0;
        const remainingBytes = Math.max(0, quotaBytes - usedBytes);
        const usagePercent =
          quotaBytes > 0
            ? Number(((usedBytes / quotaBytes) * 100).toFixed(2))
            : 0;

        totalUsedBytes += usedBytes;
        totalObjects += objectCount;

        return {
          tenantId: tenant.id,
          tenantName: tenant.name,
          tenantSlug: tenant.slug,
          tenantStatus: tenant.status,
          planName: tenant.planName ?? 'Unassigned',
          quotaMb,
          quotaBytes,
          usedBytes,
          remainingBytes,
          objectCount,
          usagePercent,
          warningLevel:
            usagePercent >= 95
              ? 'CRITICAL'
              : usagePercent >= 80
                ? 'WARNING'
                : 'NORMAL',
          recordedAt: tenant.recordedAt ?? null,
          hasSnapshot: Boolean(tenant.recordedAt),
        };
      });

      const largestTenants = [...tenantRows]
        .sort((a, b) => b.usedBytes - a.usedBytes)
        .slice(0, 8);

      return {
        r2Configured,
        integrationStatus: r2Configured ? 'CONNECTED' : 'UNCONFIGURED',
        totalUsedBytes,
        totalObjects,
        tenants: tenantRows,
        largestTenants,
      };
    });
  }

  async scanAllTenantsFromR2(actorUserId: string) {
    if (!this.r2Service.client || !this.r2Service.bucketName) {
      throw new ServiceUnavailableException(
        'Cloudflare R2 credentials and bucket are not configured; cannot fabricate usage data.',
      );
    }

    const tenants = await this.database.withPlatformAdminTransaction(
      actorUserId,
      async (tx) => {
        const result = await tx.query({
          text: `SELECT id, name FROM "Tenant"`,
        });
        return result.rows;
      },
    );

    const results: Array<{
      tenantId: string;
      objectCount: number;
      usedBytes: number;
    }> = [];

    for (const tenant of tenants) {
      const usage = await this.r2Service.listTenantBucketUsage(tenant.id);
      await this.database.withTenantTransaction(tenant.id, (tx) =>
        tx.query({
          text: `INSERT INTO "StorageUsageSnapshot"
            (id, "tenantId", "objectCount", "usedBytes")
            VALUES ($1, $2, $3, $4)`,
          values: [randomUUID(), tenant.id, usage.objectCount, usage.usedBytes],
        }),
      );
      results.push({
        tenantId: tenant.id,
        objectCount: usage.objectCount,
        usedBytes: usage.usedBytes,
      });
    }

    await this.auditService?.recordPlatformEvent(actorUserId, {
      action: 'R2_STORAGE_SCAN_COMPLETED',
      targetType: 'StorageUsageSnapshot',
      metadata: { scannedTenants: results.length },
    });

    return {
      scannedCount: results.length,
      results,
    };
  }
}
