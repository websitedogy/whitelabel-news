import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AuditService } from '../auth/audit.service.js';
import { DatabaseService } from '../database/database.service.js';
import {
  ADDON_DEFINITIONS,
  type AddonStatus,
  getAddonDefinition,
  sanitizeAddonConfig,
} from './addon-registry.js';

interface StoredAddon {
  id: string;
  enabled?: boolean;
  config?: Record<string, unknown>;
}

@Injectable()
export class AddonsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly auditService: AuditService,
  ) {}

  async listCatalog(actorUserId: string) {
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const result = await tx.query<{ id: string; status: AddonStatus }>({
        text: `SELECT id, status FROM "PlatformAddon" ORDER BY id`,
      });
      const statusById = new Map(result.rows.map((row) => [row.id, row.status]));
      return ADDON_DEFINITIONS.map((definition) => ({
        ...definition,
        status: statusById.get(definition.id) ?? 'PENDING',
      }));
    });
  }

  async updateApproval(
    actorUserId: string,
    addonId: string,
    status: AddonStatus,
  ) {
    const definition = getAddonDefinition(addonId);
    if (!definition) {
      throw new NotFoundException('Addon is not part of the platform registry.');
    }

    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const result = await tx.query<{ id: string; status: AddonStatus }>({
        text: `UPDATE "PlatformAddon" SET status = $2, "updatedAt" = NOW()
          WHERE id = $1 RETURNING id, status`,
        values: [addonId, status],
      });
      if (!result.rows[0]) {
        throw new NotFoundException('Addon registry entry not found.');
      }
      await this.auditService.recordPlatformEvent(
        actorUserId,
        {
          action: 'PLATFORM_ADDON_APPROVAL_UPDATED',
          targetType: 'PlatformAddon',
          targetId: addonId,
          metadata: { status },
        },
        tx,
      );
      return { ...definition, status: result.rows[0].status };
    });
  }

  async listTenantAddons(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, (tx) =>
      this.getTenantAddonOptions(tx, tenantId),
    );
  }

  async updateTenantAddon(
    tenantId: string,
    actorUserId: string,
    addonId: string,
    enabled: boolean,
    requestedConfig?: Record<string, unknown>,
  ) {
    const definition = getAddonDefinition(addonId);
    if (!definition) {
      throw new NotFoundException('Addon is not part of the platform registry.');
    }
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      await tx.query({
        text: `INSERT INTO "TenantWebsiteConfig" ("tenantId")
          VALUES ($1) ON CONFLICT ("tenantId") DO NOTHING`,
        values: [tenantId],
      });
      const configResult = await tx.query<{
        addons: unknown;
      }>({
        text: `SELECT addons FROM "TenantWebsiteConfig"
          WHERE "tenantId" = $1 FOR UPDATE`,
        values: [tenantId],
      });
      const storedAddons = this.readStoredAddons(configResult.rows[0]?.addons);
      const currentAddon = storedAddons.find((item) => item.id === addonId);
      const config = sanitizeAddonConfig(
        addonId,
        requestedConfig ?? currentAddon?.config ?? definition.defaultConfig,
        enabled,
      );
      const plan = await this.getPlanEntitlements(tx, tenantId);
      const approval = await tx.query<{ status: AddonStatus }>({
        text: `SELECT status FROM "PlatformAddon" WHERE id = $1`,
        values: [addonId],
      });
      const status = approval.rows[0]?.status;
      if (enabled && status !== 'APPROVED') {
        throw new ConflictException(
          'This addon must be approved by Super Admin before it can be enabled.',
        );
      }
      if (enabled && !plan.allowedAddonIds.includes(addonId)) {
        throw new ForbiddenException(
          'This addon is not included in the tenant subscription plan.',
        );
      }

      const next = new Map<string, StoredAddon>();
      for (const item of storedAddons) {
        const registered = getAddonDefinition(item.id);
        if (!registered) continue;
        const safeConfig = sanitizeAddonConfig(
          item.id,
          item.config ?? registered.defaultConfig,
          false,
        );
        next.set(item.id, {
          id: item.id,
          enabled: item.enabled === true,
          config: safeConfig,
        });
      }
      next.set(addonId, { id: addonId, enabled, config });
      const nextAddons = [...next.values()];
      await tx.query({
        text: `UPDATE "TenantWebsiteConfig" SET addons = $2::jsonb,
            "updatedBy" = $3, "updatedAt" = NOW()
          WHERE "tenantId" = $1`,
        values: [tenantId, JSON.stringify(nextAddons), actorUserId],
      });
      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'TENANT_ADDON_UPDATED',
          targetType: 'PlatformAddon',
          targetId: addonId,
          metadata: { enabled, configKeys: Object.keys(config) },
        },
        tx,
      );
      return {
        ...definition,
        status: status ?? 'PENDING',
        planAllowed: plan.allowedAddonIds.includes(addonId),
        requestedEnabled: enabled,
        enabled: enabled && status === 'APPROVED' && plan.allowedAddonIds.includes(addonId),
        config,
      };
    });
  }

  async getPublicAddons(tx: PoolClient, tenantId: string) {
    const options = await this.getTenantAddonOptions(tx, tenantId);
    return options
      .filter(
        (addon) =>
          addon.enabled &&
          addon.status === 'APPROVED' &&
          addon.planAllowed,
      )
      .map(({ id, config }) => ({ id, config }));
  }

  private async getTenantAddonOptions(tx: PoolClient, tenantId: string) {
    const [entitlements, approvals] = await Promise.all([
      this.getPlanEntitlements(tx, tenantId),
      tx.query<{ id: string; status: AddonStatus }>({
        text: `SELECT id, status FROM "PlatformAddon"`,
      }),
    ]);
    const tenantConfig = await tx.query<{ addons: unknown }>({
      text: `SELECT addons FROM "TenantWebsiteConfig" WHERE "tenantId" = $1`,
      values: [tenantId],
    });
    const storedById = new Map(
      this.readStoredAddons(tenantConfig.rows[0]?.addons).map((item) => [
        item.id,
        item,
      ]),
    );
    const statusById = new Map(
      approvals.rows.map((row) => [row.id, row.status]),
    );
    return ADDON_DEFINITIONS.map((definition) => {
      const stored = storedById.get(definition.id);
      const status = statusById.get(definition.id) ?? 'PENDING';
      const planAllowed = entitlements.allowedAddonIds.includes(definition.id);
      let configError = false;
      let config: ReturnType<typeof sanitizeAddonConfig>;
      try {
        config = sanitizeAddonConfig(
          definition.id,
          stored?.config ?? definition.defaultConfig,
          stored?.enabled === true,
        );
      } catch (error) {
        if (!(error instanceof BadRequestException)) throw error;
        configError = true;
        config = sanitizeAddonConfig(definition.id, definition.defaultConfig, false);
      }
      return {
        ...definition,
        status,
        planAllowed,
        requestedEnabled: stored?.enabled === true,
        enabled:
          stored?.enabled === true &&
          status === 'APPROVED' &&
          planAllowed &&
          !configError,
        config,
        configurationError: configError,
      };
    });
  }

  private async getPlanEntitlements(
    tx: PoolClient,
    tenantId: string,
  ): Promise<{ allowedAddonIds: string[] }> {
    const result = await tx.query<{ allowedAddonIds: string[] | null }>({
      text: `SELECT p."allowedAddonIds"
        FROM "TenantSubscription" s
        JOIN "Plan" p ON p.id = s."planId"
        WHERE s."tenantId" = $1 AND s.status IN ('ACTIVE', 'TRIAL')
        ORDER BY s."createdAt" DESC
        LIMIT 1`,
      values: [tenantId],
    });
    return { allowedAddonIds: result.rows[0]?.allowedAddonIds ?? [] };
  }

  private readStoredAddons(value: unknown): StoredAddon[] {
    if (value === null || value === undefined) return [];
    if (!Array.isArray(value)) {
      throw new ConflictException(
        'Stored addon settings are invalid; contact platform support.',
      );
    }
    return value.flatMap((item) => {
      if (
        typeof item !== 'object' ||
        item === null ||
        Array.isArray(item) ||
        typeof (item as Record<string, unknown>).id !== 'string'
      ) {
        return [];
      }
      const entry = item as Record<string, unknown>;
      return [
        {
          id: entry.id as string,
          enabled: entry.enabled === true,
          config:
            typeof entry.config === 'object' &&
            entry.config !== null &&
            !Array.isArray(entry.config)
              ? (entry.config as Record<string, unknown>)
              : undefined,
        },
      ];
    });
  }
}
