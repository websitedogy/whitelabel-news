import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';

const GRACE_PERIOD_DAYS = 7;

@Injectable()
export class SubscriptionLifecycleService {
  constructor(private readonly database: DatabaseService) {}

  async processDueSubscriptions(): Promise<void> {
    const tenants = await this.database.query<{ id: string }>({
      text: `SELECT id FROM "Tenant" ORDER BY id`,
    });

    for (const tenant of tenants.rows) {
      await this.processTenant(tenant.id);
    }
  }

  private async processTenant(tenantId: string): Promise<void> {
    await this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query<{
        id: string;
        planId: string;
        status: string;
        billingCycle: 'MONTHLY' | 'ANNUAL';
        currentPeriodEnd: Date;
        trialEndsAt: Date | null;
        gracePeriodEndsAt: Date | null;
        pendingPlanId: string | null;
        pendingBillingCycle: 'MONTHLY' | 'ANNUAL' | null;
        createdAt: Date;
        effectiveMonthlyPrice: number;
        effectiveAnnualPrice: number;
        pendingMonthlyPrice: number | null;
        pendingAnnualPrice: number | null;
        pendingCurrency: string | null;
      }>({
        text: `SELECT s.id, s."planId", s.status, s."billingCycle",
            s."currentPeriodEnd", s."trialEndsAt", s."gracePeriodEndsAt",
            s."pendingPlanId", s."pendingBillingCycle", s."createdAt",
            s."effectiveMonthlyPrice", s."effectiveAnnualPrice",
            s."pendingMonthlyPrice", s."pendingAnnualPrice",
            s."pendingCurrency"
          FROM "TenantSubscription" s
          WHERE s."tenantId" = $1
            AND (
              (s.status IN ('ACTIVE', 'TRIAL') AND s."currentPeriodEnd" <= NOW())
              OR (s.status = 'PAST_DUE' AND s."gracePeriodEndsAt" <= NOW())
              OR (s.status = 'PENDING_PAYMENT'
                AND s."createdAt" <= NOW() - INTERVAL '24 hours')
            )
          ORDER BY s."createdAt" DESC
          LIMIT 100
          FOR UPDATE OF s SKIP LOCKED`,
        values: [tenantId],
      });

      for (const subscription of result.rows) {
        const now = new Date();
        if (subscription.status === 'PENDING_PAYMENT') {
          await tx.query({
            text: `UPDATE "TenantSubscription"
              SET status = 'EXPIRED', "updatedAt" = NOW()
              WHERE id = $1 AND status = 'PENDING_PAYMENT'`,
            values: [subscription.id],
          });
          await this.recordHistory(
            tx,
            tenantId,
            subscription.id,
            subscription.planId,
            'PENDING_PAYMENT',
            'EXPIRED',
            'Checkout expired without a successful payment.',
          );
          continue;
        }

        const pendingPlanIsFree =
          subscription.pendingPlanId !== null &&
          subscription.pendingMonthlyPrice === 0 &&
          subscription.pendingAnnualPrice === 0;
        const currentPlanIsFree =
          subscription.effectiveMonthlyPrice === 0 &&
          subscription.effectiveAnnualPrice === 0;

        if (
          subscription.status === 'ACTIVE' &&
          (pendingPlanIsFree ||
            (currentPlanIsFree && subscription.pendingPlanId === null))
        ) {
          if (subscription.pendingPlanId) {
            const pendingPlan = await tx.query<{
              id: string;
              maxEditors: number;
              maxStorageMb: number;
              maxArticles: number | null;
            }>({
              text: `SELECT id, "maxEditors", "maxStorageMb", "maxArticles"
                FROM "Plan" WHERE id = $1 AND status = 'ACTIVE'`,
              values: [subscription.pendingPlanId],
            });
            const plan = pendingPlan.rows[0];
            if (plan) {
              const billingCycle =
                subscription.pendingBillingCycle ?? subscription.billingCycle;
              const nextEnd = this.nextPeriodEnd(now, billingCycle);
              await tx.query({
                text: `UPDATE "TenantSubscription" SET "planId" = $2,
                    "effectiveMaxEditors" = $3, "effectiveMaxStorageMb" = $4,
                    "effectiveMaxArticles" = $5, "billingCycle" = $6,
                    "currentPeriodStart" = $7, "currentPeriodEnd" = $8,
                    "effectiveMonthlyPrice" = $9,
                    "effectiveAnnualPrice" = $10,
                    "effectiveCurrency" = $11, "pendingPlanId" = NULL,
                    "pendingBillingCycle" = NULL, "pendingMonthlyPrice" = NULL,
                    "pendingAnnualPrice" = NULL, "pendingCurrency" = NULL,
                    "updatedAt" = NOW()
                  WHERE id = $1`,
                values: [
                  subscription.id,
                  plan.id,
                  plan.maxEditors,
                  plan.maxStorageMb,
                  plan.maxArticles,
                  billingCycle,
                  now,
                  nextEnd,
                  subscription.pendingMonthlyPrice,
                  subscription.pendingAnnualPrice,
                  subscription.pendingCurrency,
                ],
              });
              await this.recordHistory(
                tx,
                tenantId,
                subscription.id,
                plan.id,
                'ACTIVE',
                'ACTIVE',
                'Scheduled plan change applied at renewal.',
              );
              continue;
            }
          }

          const nextEnd = this.nextPeriodEnd(
            new Date(Math.max(now.getTime(), subscription.currentPeriodEnd.getTime())),
            subscription.billingCycle,
          );
          await tx.query({
            text: `UPDATE "TenantSubscription" SET "currentPeriodStart" = $2,
                "currentPeriodEnd" = $3, "updatedAt" = NOW()
              WHERE id = $1 AND status = 'ACTIVE'`,
            values: [subscription.id, now, nextEnd],
          });
          continue;
        }

        if (subscription.status === 'PAST_DUE') {
          const suspended = await tx.query<{ id: string }>({
            text: `UPDATE "Tenant" SET status = 'SUSPENDED', "updatedAt" = NOW()
              WHERE id = $1 AND status = 'ACTIVE' RETURNING id`,
            values: [tenantId],
          });
          await tx.query({
            text: `UPDATE "TenantSubscription" SET status = 'SUSPENDED',
                "suspendedAt" = NOW(), "billingSuspendedTenant" = $2,
                "updatedAt" = NOW()
              WHERE id = $1 AND status = 'PAST_DUE'`,
            values: [subscription.id, Boolean(suspended.rows[0])],
          });
          await this.recordHistory(
            tx,
            tenantId,
            subscription.id,
            subscription.planId,
            'PAST_DUE',
            'SUSPENDED',
            'Payment grace period expired; tenant access suspended.',
          );
          continue;
        }

        const gracePeriodEndsAt = new Date(
          now.getTime() + GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000,
        );
        await tx.query({
          text: `UPDATE "TenantSubscription" SET status = 'PAST_DUE',
              "gracePeriodEndsAt" = $2, "updatedAt" = NOW()
            WHERE id = $1 AND status IN ('ACTIVE', 'TRIAL')`,
          values: [subscription.id, gracePeriodEndsAt],
        });
        await this.recordHistory(
          tx,
          tenantId,
          subscription.id,
          subscription.planId,
          subscription.status,
          'PAST_DUE',
          subscription.status === 'TRIAL'
            ? 'Trial period ended; payment grace period started.'
            : 'Billing period ended without a successful renewal.',
        );
      }
    });
  }

  private nextPeriodEnd(start: Date, billingCycle: 'MONTHLY' | 'ANNUAL'): Date {
    const end = new Date(start);
    if (billingCycle === 'ANNUAL') {
      const month = end.getUTCMonth();
      const day = end.getUTCDate();
      end.setUTCDate(1);
      end.setUTCFullYear(end.getUTCFullYear() + 1);
      end.setUTCMonth(month);
      const lastDay = new Date(
        Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0),
      ).getUTCDate();
      end.setUTCDate(Math.min(day, lastDay));
    } else {
      const day = end.getUTCDate();
      end.setUTCDate(1);
      end.setUTCMonth(end.getUTCMonth() + 1);
      const lastDay = new Date(
        Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0),
      ).getUTCDate();
      end.setUTCDate(Math.min(day, lastDay));
    }
    return end;
  }

  private async recordHistory(
    tx: import('pg').PoolClient,
    tenantId: string,
    subscriptionId: string,
    planId: string,
    previousStatus: string,
    nextStatus: string,
    reason: string,
  ): Promise<void> {
    await tx.query({
      text: `INSERT INTO "SubscriptionHistory"
        (id, "tenantId", "subscriptionId", "planId", "previousStatus",
         "nextStatus", reason, "changedByUserId")
        VALUES ($1, $2, $3, $4, $5::"SubscriptionStatus",
          $6::"SubscriptionStatus", $7, NULL)`,
      values: [
        randomUUID(),
        tenantId,
        subscriptionId,
        planId,
        previousStatus,
        nextStatus,
        reason,
      ],
    });
  }
}
