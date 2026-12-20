import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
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
    allowedThemeIds: ['modern'],
    features: ['Custom domain website', 'Up to 2 editors', '1 GB R2 storage'],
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
    allowedThemeIds: ['modern', 'classic'],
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
    allowedThemeIds: ['modern', 'classic', 'magazine'],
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
    allowedThemeIds: ['modern', 'classic', 'magazine'],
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
            "mediaUploadLimitMb", features, "allowedThemeIds", status, "isDefault")
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $13, 'ACTIVE', $12)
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
            [...plan.features],
            plan.isDefault,
            plan.allowedThemeIds,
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
      const createdResult = await tx.query({
        text: `INSERT INTO "Plan" (id, name, slug, description, "monthlyPrice",
          "annualPrice", "maxEditors", "maxStorageMb", "maxArticles",
          "mediaUploadLimitMb", features, "allowedThemeIds", status)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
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
          dto.features ?? [],
          dto.status ?? 'ACTIVE',
          dto.allowedThemeIds ?? ['modern'],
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
      const updatedResult = await tx.query({
        text: `UPDATE "Plan" SET name = $2, description = $3, "monthlyPrice" = $4,
          "annualPrice" = $5, "maxEditors" = $6, "maxStorageMb" = $7,
          "maxArticles" = $8, "mediaUploadLimitMb" = $9, features = $10,
          "allowedThemeIds" = $11,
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
          dto.features ?? existing.features,
          dto.allowedThemeIds ?? existing.allowedThemeIds ?? ['modern'],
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
