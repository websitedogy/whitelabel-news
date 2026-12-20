import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service.js';
import type { CreatePlanDto, UpdatePlanDto } from './plans.dto.js';

const DEFAULT_SAAS_PLANS = [
  {
    name: 'Free',
    slug: 'free',
    description: 'Entry tier for evaluating white-label news portals.',
    monthlyPrice: 0,
    annualPrice: 0,
    maxEditors: 2,
    maxStorageMb: 1024,
    maxArticles: 100,
    mediaUploadLimitMb: 5,
    customDomainSupport: false,
    pageBuilderLevel: 'BASIC',
    analyticsLevel: 'BASIC',
    customBrandingEnabled: false,
    allowedAddonIds: [],
    allowedThemeIds: ['modern'],
    allowedAdPlacements: [],
    features: ['Platform subdomain', 'Up to 2 editors', '1 GB R2 storage'],
    isDefault: true,
  },
  {
    name: 'Starter',
    slug: 'starter',
    description: 'Local digital newsrooms with custom domain support.',
    monthlyPrice: 2499,
    annualPrice: 24990,
    maxEditors: 10,
    maxStorageMb: 10240,
    maxArticles: 2500,
    mediaUploadLimitMb: 15,
    customDomainSupport: true,
    pageBuilderLevel: 'BASIC',
    analyticsLevel: 'BASIC',
    customBrandingEnabled: true,
    allowedAddonIds: [],
    allowedThemeIds: ['modern', 'classic'],
    allowedAdPlacements: ['homepage-banner', 'footer'],
    features: [
      'Custom domain + DNS TXT verification',
      'Up to 10 editors',
      '10 GB R2 storage',
    ],
    isDefault: false,
  },
  {
    name: 'Professional',
    slug: 'professional',
    description: 'Multi-desk news organizations with editorial approval workflows.',
    monthlyPrice: 7999,
    annualPrice: 79990,
    maxEditors: 35,
    maxStorageMb: 51200,
    maxArticles: 25000,
    mediaUploadLimitMb: 50,
    customDomainSupport: true,
    pageBuilderLevel: 'ADVANCED',
    analyticsLevel: 'ADVANCED',
    customBrandingEnabled: true,
    allowedAddonIds: [],
    allowedThemeIds: ['modern', 'classic', 'magazine'],
    allowedAdPlacements: [
      'header',
      'below-navigation',
      'homepage-banner',
      'sidebar',
      'in-article',
      'footer',
      'mobile',
    ],
    features: [
      'Custom domain + priority SSL readiness',
      'Up to 35 editors',
      '50 GB R2 storage',
      'Granular role templates',
    ],
    isDefault: false,
  },
  {
    name: 'Enterprise',
    slug: 'enterprise',
    description: 'High-volume publishers with unlimited articles and dedicated capacity.',
    monthlyPrice: 24999,
    annualPrice: 249990,
    maxEditors: 250,
    maxStorageMb: 256000,
    maxArticles: null,
    mediaUploadLimitMb: 100,
    customDomainSupport: true,
    pageBuilderLevel: 'ADVANCED',
    analyticsLevel: 'ADVANCED',
    customBrandingEnabled: true,
    allowedAddonIds: [],
    allowedThemeIds: ['modern', 'classic', 'magazine'],
    allowedAdPlacements: [
      'header',
      'below-navigation',
      'homepage-banner',
      'sidebar',
      'in-article',
      'between-articles',
      'footer',
      'mobile',
    ],
    features: [
      'Unlimited articles',
      'Up to 250 editors',
      '250 GB R2 storage',
      'Dedicated audit retention',
    ],
    isDefault: false,
  },
] as const;

@Injectable()
export class PlanManagementService implements OnModuleInit {
  private readonly logger = new Logger(PlanManagementService.name);
  private seeded = false;

  constructor(
    private readonly database: DatabaseService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.SKIP_DB_CONNECT === 'true') {
      return;
    }
    try {
      await this.ensureDefaultPlansSeeded();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      this.logger.warn(`Deferred default plans seed: ${msg}`);
    }
  }

  async ensureDefaultPlansSeeded(): Promise<void> {
    if (this.seeded) {
      return;
    }

    const existingCount = await this.database.query<{ count: string }>({
      text: `SELECT COUNT(*)::text AS count FROM "Plan"`,
    });
    if (Number(existingCount.rows[0]?.count ?? 0) === 0) {
      for (const plan of DEFAULT_SAAS_PLANS) {
        await this.database.query({
          text: `INSERT INTO "Plan" (id, name, slug, description, "monthlyPrice",
            "annualPrice", "maxEditors", "maxStorageMb", "maxArticles",
            "mediaUploadLimitMb", "customDomainSupport", "pageBuilderLevel",
            "analyticsLevel", "customBrandingEnabled", features,
            "allowedAddonIds", "allowedThemeIds", "allowedAdPlacements",
            status, "isDefault")
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
              $13, $14, $15, $16, $17, $18, 'ACTIVE', $19)
            ON CONFLICT (slug) DO NOTHING`,
          values: [
            randomUUID(),
            plan.name,
            plan.slug,
            plan.description,
            plan.monthlyPrice,
            plan.annualPrice,
            plan.maxEditors,
            plan.maxStorageMb,
            plan.maxArticles,
            plan.mediaUploadLimitMb,
            plan.customDomainSupport,
            plan.pageBuilderLevel,
            plan.analyticsLevel,
            plan.customBrandingEnabled,
            [...plan.features],
            [...plan.allowedAddonIds],
            [...plan.allowedThemeIds],
            [...plan.allowedAdPlacements],
            plan.isDefault,
          ],
        });
      }
    }

    this.seeded = true;
  }

  async listPlans(actorUserId: string) {
    await this.ensureDefaultPlansSeeded();

    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const result = await tx.query({
        text: `SELECT p.*, COUNT(s.id)::int AS "_count_subscriptions"
          FROM "Plan" p
          LEFT JOIN "TenantSubscription" s ON s."planId" = p.id
          GROUP BY p.id
          ORDER BY p."monthlyPrice" ASC`,
      });
      return result.rows.map((row) => ({
        ...row,
        _count: { subscriptions: row._count_subscriptions },
      }));
    });
  }

  async createPlan(actorUserId: string, dto: CreatePlanDto) {
    const slug = dto.slug.trim().toLowerCase();
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      await this.assertApprovedAddons(tx, dto.allowedAddonIds ?? []);
      const createdResult = await tx.query({
        text: `INSERT INTO "Plan" (id, name, slug, description, "monthlyPrice",
          "annualPrice", "maxEditors", "maxStorageMb", "maxArticles",
          "mediaUploadLimitMb", "customDomainSupport", "pageBuilderLevel",
          "analyticsLevel", "customBrandingEnabled", features,
          "allowedAddonIds", "allowedThemeIds", "allowedAdPlacements", status)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
            $13, $14, $15, $16, $17, $18, $19)
          RETURNING *`,
        values: [
          randomUUID(),
          dto.name.trim(),
          slug,
          dto.description?.trim() ?? null,
          dto.monthlyPrice,
          dto.annualPrice,
          dto.maxEditors,
          dto.maxStorageMb,
          dto.maxArticles ?? null,
          dto.mediaUploadLimitMb,
          dto.customDomainSupport ?? false,
          dto.pageBuilderLevel ?? 'BASIC',
          dto.analyticsLevel ?? 'BASIC',
          dto.customBrandingEnabled ?? false,
          dto.features ?? [],
          dto.allowedAddonIds ?? [],
          dto.allowedThemeIds ?? ['modern'],
          dto.allowedAdPlacements ?? [],
          dto.status ?? 'ACTIVE',
        ],
      });
      const created = createdResult.rows[0];

      await this.recordAudit(tx, actorUserId, 'PLAN_CREATED', created.id, {
        name: created.name,
        slug: created.slug,
      });

      return created;
    });
  }

  async updatePlan(actorUserId: string, planId: string, dto: UpdatePlanDto) {
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const existingResult = await tx.query({
        text: `SELECT * FROM "Plan" WHERE id = $1 FOR UPDATE`,
        values: [planId],
      });
      const existing = existingResult.rows[0];
      if (!existing) {
        throw new NotFoundException('Plan not found.');
      }

      // Updating a Plan updates catalog metadata cleanly without silently altering
      // snapshotted effective limits on existing TenantSubscription records.
      if (dto.allowedAddonIds !== undefined) {
        await this.assertApprovedAddons(tx, dto.allowedAddonIds);
      }
      const updatedResult = await tx.query({
        text: `UPDATE "Plan" SET name = $2, description = $3, "monthlyPrice" = $4,
          "annualPrice" = $5, "maxEditors" = $6, "maxStorageMb" = $7,
          "maxArticles" = $8, "mediaUploadLimitMb" = $9,
          "customDomainSupport" = $10, "pageBuilderLevel" = $11,
          "analyticsLevel" = $12, "customBrandingEnabled" = $13,
          features = $14,
          "allowedAddonIds" = $15,
          "allowedThemeIds" = $16, "allowedAdPlacements" = $17,
          "updatedAt" = NOW()
          WHERE id = $1 RETURNING *`,
        values: [
          planId,
          dto.name?.trim() ?? existing.name,
          dto.description !== undefined
            ? dto.description.trim() || null
            : existing.description,
          dto.monthlyPrice ?? existing.monthlyPrice,
          dto.annualPrice ?? existing.annualPrice,
          dto.maxEditors ?? existing.maxEditors,
          dto.maxStorageMb ?? existing.maxStorageMb,
          dto.maxArticles !== undefined ? dto.maxArticles : existing.maxArticles,
          dto.mediaUploadLimitMb ?? existing.mediaUploadLimitMb,
          dto.customDomainSupport ?? existing.customDomainSupport,
          dto.pageBuilderLevel ?? existing.pageBuilderLevel,
          dto.analyticsLevel ?? existing.analyticsLevel,
          dto.customBrandingEnabled ?? existing.customBrandingEnabled,
          dto.features ?? existing.features,
          dto.allowedAddonIds ?? existing.allowedAddonIds ?? [],
          dto.allowedThemeIds ?? existing.allowedThemeIds ?? ['modern'],
          dto.allowedAdPlacements ?? existing.allowedAdPlacements ?? [],
        ],
      });
      const updated = updatedResult.rows[0];

      await this.recordAudit(tx, actorUserId, 'PLAN_UPDATED', planId, {
        name: updated.name,
        monthlyPrice: updated.monthlyPrice,
        maxEditors: updated.maxEditors,
      });

      return updated;
    });
  }

  private async assertApprovedAddons(tx: PoolClient, addonIds: string[]) {
    if (addonIds.length === 0) return;
    const result = await tx.query<{ id: string; status: string }>({
      text: `SELECT id, status FROM "PlatformAddon" WHERE id = ANY($1::text[])`,
      values: [addonIds],
    });
    if (
      result.rows.length !== addonIds.length ||
      result.rows.some((addon) => addon.status !== 'APPROVED')
    ) {
      throw new ConflictException(
        'Only registered and Super Admin-approved addons can be assigned to plans.',
      );
    }
  }

  async updatePlanStatus(
    actorUserId: string,
    planId: string,
    status: 'ACTIVE' | 'INACTIVE',
  ) {
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const existingResult = await tx.query({
        text: `SELECT id FROM "Plan" WHERE id = $1`,
        values: [planId],
      });
      const existing = existingResult.rows[0];
      if (!existing) {
        throw new NotFoundException('Plan not found.');
      }

      const updatedResult = await tx.query({
        text: `UPDATE "Plan" SET status = $2, "updatedAt" = NOW()
          WHERE id = $1 RETURNING *`,
        values: [planId, status],
      });
      const updated = updatedResult.rows[0];

      await this.recordAudit(
        tx,
        actorUserId,
        status === 'ACTIVE' ? 'PLAN_ACTIVATED' : 'PLAN_DEACTIVATED',
        planId,
      );

      return updated;
    });
  }

  async listPlanSubscribers(actorUserId: string, planId: string) {
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const planResult = await tx.query({
        text: `SELECT * FROM "Plan" WHERE id = $1`,
        values: [planId],
      });
      const plan = planResult.rows[0];
      if (!plan) {
        throw new NotFoundException('Plan not found.');
      }

      const subscriptions = await tx.query({
        text: `SELECT s.*, json_build_object('id', t.id, 'name', t.name,
          'slug', t.slug, 'status', t.status) AS tenant
          FROM "TenantSubscription" s
          JOIN "Tenant" t ON t.id = s."tenantId"
          WHERE s."planId" = $1 ORDER BY s."createdAt" DESC`,
        values: [planId],
      });

      return { plan, subscriptions: subscriptions.rows };
    });
  }

  private async recordAudit(
    tx: import('pg').PoolClient,
    actorUserId: string,
    action: string,
    targetId: string,
    metadata?: Record<string, unknown>,
  ) {
    await tx.query({
      text: `INSERT INTO "AuditLog"
        (id, "actorUserId", action, "targetType", "targetId", metadata)
        VALUES ($1, $2, $3, 'Plan', $4, $5::jsonb)`,
      values: [
        randomUUID(),
        actorUserId,
        action,
        targetId,
        metadata ? JSON.stringify(metadata) : null,
      ],
    });
  }
}
