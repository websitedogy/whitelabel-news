import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import type {
  AssignSubscriptionDto,
  ListSubscriptionsQueryDto,
  UpdateSubscriptionDto,
} from './subscriptions.dto.js';

@Injectable()
export class SubscriptionService {
  constructor(
    private readonly database: DatabaseService,
  ) {}

  async listSubscriptions(
    actorUserId: string,
    query: ListSubscriptionsQueryDto = {},
  ) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const filters: string[] = [];
      const values: unknown[] = [];
      if (query.status) {
        values.push(query.status);
        filters.push(`s.status = $${values.length}`);
      }
      if (query.tenantId?.trim()) {
        values.push(query.tenantId.trim());
        filters.push(`s."tenantId" = $${values.length}`);
      }
      const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

      const [totalResult, itemsResult] = await Promise.all([
        tx.query({
          text: `SELECT COUNT(*)::int AS total FROM "TenantSubscription" s ${where}`,
          values,
        }),
        tx.query({
          text: `SELECT s.*,
            json_build_object('id', t.id, 'name', t.name, 'slug', t.slug,
              'status', t.status) AS tenant,
            row_to_json(p) AS plan
            FROM "TenantSubscription" s
            JOIN "Tenant" t ON t.id = s."tenantId"
            JOIN "Plan" p ON p.id = s."planId"
            ${where}
            ORDER BY s."createdAt" DESC
            LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
          values: [...values, pageSize, skip],
        }),
      ]);
      const total = totalResult.rows[0]?.total ?? 0;
      const items = itemsResult.rows;

      return {
        items,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
      };
    });
  }

  async assignPlanToTenant(actorUserId: string, dto: AssignSubscriptionDto) {
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const [tenantResult, planResult] = await Promise.all([
        tx.query({
          text: `SELECT * FROM "Tenant" WHERE id = $1`,
          values: [dto.tenantId],
        }),
        tx.query({
          text: `SELECT * FROM "Plan" WHERE id = $1`,
          values: [dto.planId],
        }),
      ]);
      const tenant = tenantResult.rows[0];
      const plan = planResult.rows[0];

      if (!tenant) {
        throw new NotFoundException('Target tenant not found.');
      }
      if (!plan || plan.status !== 'ACTIVE') {
        throw new BadRequestException(
          'Target plan not found or is currently inactive.',
        );
      }

      const now = new Date();
      const status = dto.status ?? (dto.trialDays ? 'TRIAL' : 'ACTIVE');
      const periodDays = dto.billingCycle === 'ANNUAL' ? 365 : 30;
      const trialEndsAt =
        status === 'TRIAL'
          ? new Date(now.getTime() + (dto.trialDays ?? 14) * 86_400_000)
          : null;
      const currentPeriodEnd =
        trialEndsAt ?? new Date(now.getTime() + periodDays * 86_400_000);

      // Preserve existing tenant limits if replacing an existing active/trial subscription
      const previousResult = await tx.query({
        text: `SELECT * FROM "TenantSubscription"
          WHERE "tenantId" = $1 AND status IN ('ACTIVE', 'TRIAL', 'PAST_DUE')
          ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE`,
        values: [tenant.id],
      });
      const previous = previousResult.rows[0];

      if (previous) {
        if (previous.razorpaySubscriptionId) {
          throw new BadRequestException(
            'This tenant has an active Razorpay subscription. Replace it through the tenant billing checkout flow.',
          );
        }
        await tx.query({
          text: `UPDATE "TenantSubscription"
            SET status = 'CANCELLED', "cancelledAt" = $2, "updatedAt" = NOW()
            WHERE id = $1`,
          values: [previous.id, now],
        });
      }

      const subscriptionResult = await tx.query({
        text: `INSERT INTO "TenantSubscription"
          (id, "tenantId", "planId", status, "billingCycle", "trialEndsAt",
           "currentPeriodStart", "currentPeriodEnd", "effectiveMaxEditors",
           "effectiveMaxStorageMb", "effectiveMaxArticles",
           "effectiveMonthlyPrice", "effectiveAnnualPrice", "effectiveCurrency")
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
          RETURNING *`,
        values: [
          randomUUID(),
          tenant.id,
          plan.id,
          status,
          dto.billingCycle,
          trialEndsAt,
          now,
          currentPeriodEnd,
          dto.maxEditorsOverride ?? plan.maxEditors,
          dto.maxStorageMbOverride ?? plan.maxStorageMb,
          dto.maxArticlesOverride !== undefined
            ? dto.maxArticlesOverride
            : plan.maxArticles,
          plan.monthlyPrice,
          plan.annualPrice,
          plan.currency,
        ],
      });
      const subscription = subscriptionResult.rows[0];
      subscription.tenant = { id: tenant.id, name: tenant.name, slug: tenant.slug };
      subscription.plan = plan;

      await tx.query({
        text: `INSERT INTO "SubscriptionHistory"
          (id, "tenantId", "subscriptionId", "planId", "previousPlanId",
           "previousStatus", "nextStatus", reason, "changedByUserId")
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        values: [
          randomUUID(),
          tenant.id,
          subscription.id,
          plan.id,
          previous?.planId ?? null,
          previous?.status ?? null,
          status,
          dto.reason?.trim() || 'Assigned by Platform Super Admin',
          actorUserId,
        ],
      });

      await this.recordAudit(tx, actorUserId, tenant.id, 'SUBSCRIPTION_ASSIGNED',
        subscription.id, {
          planId: plan.id,
          planSlug: plan.slug,
          status,
          billingCycle: dto.billingCycle,
          effectiveMaxEditors: subscription.effectiveMaxEditors,
          effectiveMaxStorageMb: subscription.effectiveMaxStorageMb,
        });

      return subscription;
    });
  }

  async updateSubscription(
    actorUserId: string,
    subscriptionId: string,
    dto: UpdateSubscriptionDto,
  ) {
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const existingResult = await tx.query({
        text: `SELECT s.*, row_to_json(p) AS plan
          FROM "TenantSubscription" s JOIN "Plan" p ON p.id = s."planId"
          WHERE s.id = $1 FOR UPDATE OF s`,
        values: [subscriptionId],
      });
      const existing = existingResult.rows[0];
      if (!existing) {
        throw new NotFoundException('Subscription not found.');
      }

      let nextPlan = existing.plan;
      if (dto.planId && dto.planId !== existing.planId) {
        const candidateResult = await tx.query({
          text: `SELECT * FROM "Plan" WHERE id = $1`,
          values: [dto.planId],
        });
        const candidate = candidateResult.rows[0];
        if (!candidate || candidate.status !== 'ACTIVE') {
          throw new BadRequestException(
            'New plan not found or is currently inactive.',
          );
        }
        nextPlan = candidate;
      }

      const nextStatus = dto.status ?? existing.status;
      const now = new Date();
      const planChanged = nextPlan.id !== existing.planId;
      if (planChanged && existing.razorpaySubscriptionId) {
        throw new BadRequestException(
          'A Razorpay-billed subscription must use the tenant billing plan-change flow.',
        );
      }
      if (
        dto.status === 'CANCELLED' &&
        existing.razorpaySubscriptionId &&
        existing.status !== 'CANCELLED'
      ) {
        throw new BadRequestException(
          'Cancel this recurring subscription with Razorpay before marking it cancelled here.',
        );
      }

      // Do not silently change existing tenant limits unless explicitly requested or overridden
      const effectiveMaxEditors =
        dto.maxEditorsOverride ??
        (dto.applyNewPlanLimits
          ? nextPlan.maxEditors
          : existing.effectiveMaxEditors);
      const effectiveMaxStorageMb =
        dto.maxStorageMbOverride ??
        (dto.applyNewPlanLimits
          ? nextPlan.maxStorageMb
          : existing.effectiveMaxStorageMb);
      const effectiveMaxArticles =
        dto.maxArticlesOverride !== undefined
          ? dto.maxArticlesOverride
          : dto.applyNewPlanLimits
            ? nextPlan.maxArticles
            : existing.effectiveMaxArticles;

      const updatedResult = await tx.query({
        text: `UPDATE "TenantSubscription" SET "planId" = $2, status = $3,
          "billingCycle" = $4, "trialEndsAt" = $5, "cancelledAt" = $6,
          "suspendedAt" = $7, "effectiveMaxEditors" = $8,
          "effectiveMaxStorageMb" = $9, "effectiveMaxArticles" = $10,
          "gracePeriodEndsAt" = CASE WHEN $3 = 'ACTIVE'
            THEN NULL ELSE "gracePeriodEndsAt" END,
          "billingSuspendedTenant" = CASE WHEN $3 = 'ACTIVE'
            THEN FALSE ELSE "billingSuspendedTenant" END,
          "effectiveMonthlyPrice" = $11, "effectiveAnnualPrice" = $12,
          "effectiveCurrency" = $13,
          "updatedAt" = NOW()
          WHERE id = $1 RETURNING *`,
        values: [
          subscriptionId,
          nextPlan.id,
          nextStatus,
          dto.billingCycle ?? existing.billingCycle,
          dto.trialDays !== undefined
            ? dto.trialDays === 0
              ? null
              : new Date(now.getTime() + dto.trialDays * 86_400_000)
            : existing.trialEndsAt,
          nextStatus === 'CANCELLED' ? now : existing.cancelledAt,
          nextStatus === 'SUSPENDED'
            ? now
            : nextStatus === 'ACTIVE'
              ? null
              : existing.suspendedAt,
          effectiveMaxEditors,
          effectiveMaxStorageMb,
          effectiveMaxArticles,
          planChanged ? nextPlan.monthlyPrice : existing.effectiveMonthlyPrice,
          planChanged ? nextPlan.annualPrice : existing.effectiveAnnualPrice,
          planChanged ? nextPlan.currency : existing.effectiveCurrency,
        ],
      });
      const updated = updatedResult.rows[0];
      if (nextStatus === 'ACTIVE' && existing.billingSuspendedTenant) {
        await tx.query({
          text: `UPDATE "Tenant" SET status = 'ACTIVE', "updatedAt" = NOW()
            WHERE id = $1 AND status = 'SUSPENDED'`,
          values: [existing.tenantId],
        });
      }
      const relatedResult = await tx.query({
        text: `SELECT t.id, t.name, t.slug FROM "Tenant" t
          WHERE t.id = $1`,
        values: [existing.tenantId],
      });
      updated.tenant = relatedResult.rows[0];
      updated.plan = nextPlan;

      await tx.query({
        text: `INSERT INTO "SubscriptionHistory"
          (id, "tenantId", "subscriptionId", "planId", "previousPlanId",
           "previousStatus", "nextStatus", reason, "changedByUserId")
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        values: [
          randomUUID(),
          existing.tenantId,
          subscriptionId,
          nextPlan.id,
          nextPlan.id !== existing.planId ? existing.planId : null,
          existing.status,
          nextStatus,
          dto.reason?.trim() || 'Updated by Platform Super Admin',
          actorUserId,
        ],
      });

      await this.recordAudit(tx, actorUserId, existing.tenantId,
        'SUBSCRIPTION_UPDATED', subscriptionId, {
          previousPlanId: existing.planId,
          nextPlanId: nextPlan.id,
          previousStatus: existing.status,
          nextStatus,
          limitsChanged: Boolean(
            dto.applyNewPlanLimits ||
              dto.maxEditorsOverride ||
              dto.maxStorageMbOverride,
          ),
        });

      return updated;
    });
  }

  async getSubscriptionHistory(actorUserId: string, subscriptionId: string) {
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      const subResult = await tx.query({
        text: `SELECT s.*,
          json_build_object('id', t.id, 'name', t.name, 'slug', t.slug) AS tenant,
          row_to_json(p) AS plan
          FROM "TenantSubscription" s
          JOIN "Tenant" t ON t.id = s."tenantId"
          JOIN "Plan" p ON p.id = s."planId"
          WHERE s.id = $1`,
        values: [subscriptionId],
      });
      const sub = subResult.rows[0];
      if (!sub) {
        throw new NotFoundException('Subscription not found.');
      }

      const historyResult = await tx.query({
        text: `SELECT h.*,
          json_build_object('id', p.id, 'name', p.name) AS plan,
          CASE WHEN pp.id IS NULL THEN NULL
            ELSE json_build_object('id', pp.id, 'name', pp.name) END AS "previousPlan",
          CASE WHEN u.id IS NULL THEN NULL
            ELSE json_build_object('id', u.id, 'email', u.email, 'name', u.name)
            END AS "changedByUser"
          FROM "SubscriptionHistory" h
          JOIN "Plan" p ON p.id = h."planId"
          LEFT JOIN "Plan" pp ON pp.id = h."previousPlanId"
          LEFT JOIN "User" u ON u.id = h."changedByUserId"
          WHERE h."subscriptionId" = $1 ORDER BY h."createdAt" DESC`,
        values: [subscriptionId],
      });

      return { subscription: sub, history: historyResult.rows };
    });
  }

  private async recordAudit(
    tx: import('pg').PoolClient,
    actorUserId: string,
    tenantId: string,
    action: string,
    targetId: string,
    metadata: Record<string, unknown>,
  ) {
    await tx.query({
      text: `INSERT INTO "AuditLog"
        (id, "tenantId", "actorUserId", action, "targetType", "targetId", metadata)
        VALUES ($1, $2, $3, $4, 'TenantSubscription', $5, $6::jsonb)`,
      values: [
        randomUUID(), tenantId, actorUserId, action, targetId,
        JSON.stringify(metadata),
      ],
    });
  }
}
