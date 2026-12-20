import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import { RazorpayService } from './razorpay.service.js';
import type {
  ChangeSubscriptionPlanDto,
  StartSubscriptionCheckoutDto,
} from './tenant-billing.dto.js';

type PlanRecord = {
  id: string;
  name: string;
  status: string;
  monthlyPrice: number;
  annualPrice: number;
  currency: string;
  maxEditors: number;
  maxStorageMb: number;
  maxArticles: number | null;
};

type CurrentSubscription = {
  id: string;
  planId: string;
  status: string;
  billingCycle: 'MONTHLY' | 'ANNUAL';
  currentPeriodEnd: Date;
  razorpaySubscriptionId: string | null;
  pendingPlanId: string | null;
  currentMonthlyPrice: number;
  currentAnnualPrice: number;
};

@Injectable()
export class TenantBillingService {
  constructor(
    private readonly database: DatabaseService,
    private readonly razorpayService: RazorpayService,
  ) {}

  async getBillingState(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const [subscriptionResult, plansResult] = await Promise.all([
        tx.query({
        text: `SELECT s.*,
            row_to_json(p) AS plan,
            CASE WHEN pending.id IS NULL THEN NULL
              ELSE row_to_json(pending) END AS "pendingPlan"
          FROM "TenantSubscription" s
          JOIN "Plan" p ON p.id = s."planId"
          LEFT JOIN "Plan" pending ON pending.id = s."pendingPlanId"
          WHERE s."tenantId" = $1
          ORDER BY CASE WHEN s.status = 'PENDING_PAYMENT' THEN 1 ELSE 0 END,
            s."createdAt" DESC
          LIMIT 1`,
        values: [tenantId],
        }),
        tx.query({
          text: `SELECT id, name, slug, currency, "monthlyPrice", "annualPrice",
              "maxEditors", "maxStorageMb", "maxArticles", "customDomainSupport",
              "pageBuilderLevel", "analyticsLevel", "customBrandingEnabled",
              "allowedThemeIds", "allowedAddonIds"
            FROM "Plan" WHERE status = 'ACTIVE'
            ORDER BY "monthlyPrice", "annualPrice"`,
        }),
      ]);
      return {
        subscription: subscriptionResult.rows[0] ?? null,
        plans: plansResult.rows,
      };
    });
  }

  async startCheckout(
    tenantId: string,
    actorUserId: string,
    dto: StartSubscriptionCheckoutDto,
  ) {
    const client = this.requireRazorpayClient();
    const { plan, current } = await this.getCheckoutContext(
      tenantId,
      dto.planId,
    );
    const amount =
      dto.billingCycle === 'ANNUAL' ? plan.annualPrice : plan.monthlyPrice;
    if (amount <= 0) {
      throw new BadRequestException(
        'Free plans do not require a Razorpay checkout.',
      );
    }
    if (current) {
      const currentEquivalent =
        current.billingCycle === 'ANNUAL'
          ? current.currentAnnualPrice / 12
          : current.currentMonthlyPrice;
      const targetEquivalent =
        dto.billingCycle === 'ANNUAL'
          ? plan.annualPrice / 12
          : plan.monthlyPrice;
      const isExistingPaidAuthorization =
        current.planId === plan.id &&
        current.billingCycle === dto.billingCycle &&
        Boolean(current.razorpaySubscriptionId);
      if (
        targetEquivalent < currentEquivalent ||
        isExistingPaidAuthorization
      ) {
        throw new ConflictException(
          'Use the scheduled plan-change flow for downgrades or an existing plan.',
        );
      }
    }

    const externalPlanId = await this.getOrCreateRazorpayPlan(
      plan,
      dto.billingCycle,
      amount,
    );
    const subscriptionId = randomUUID();
    const now = new Date();
    const periodEnd = this.nextPeriodEnd(now, dto.billingCycle);

    await this.database.withTenantTransaction(tenantId, async (tx) => {
      const currentResult = await tx.query<CurrentSubscription>({
        text: `SELECT s.id, s."planId", s.status, s."billingCycle",
            s."currentPeriodEnd", s."razorpaySubscriptionId", s."pendingPlanId",
            s."effectiveMonthlyPrice" AS "currentMonthlyPrice",
            s."effectiveAnnualPrice" AS "currentAnnualPrice"
          FROM "TenantSubscription" s
          JOIN "Plan" p ON p.id = s."planId"
          WHERE s."tenantId" = $1
            AND s.status IN ('ACTIVE', 'TRIAL', 'PAST_DUE')
          ORDER BY s."createdAt" DESC LIMIT 1 FOR UPDATE OF s`,
        values: [tenantId],
      });
      const lockedCurrent = currentResult.rows[0];
      if (current && lockedCurrent?.id !== current.id) {
        throw new ConflictException(
          'The subscription changed while checkout was being prepared.',
        );
      }
      if (lockedCurrent?.pendingPlanId) {
        throw new ConflictException(
          'A plan change is already scheduled for this subscription.',
        );
      }
      const pendingResult = await tx.query<{ id: string }>({
        text: `SELECT id FROM "TenantSubscription"
          WHERE "tenantId" = $1 AND status = 'PENDING_PAYMENT'
            AND "createdAt" > NOW() - INTERVAL '24 hours'
          LIMIT 1`,
        values: [tenantId],
      });
      if (pendingResult.rows[0]) {
        throw new ConflictException(
          'A subscription checkout is already awaiting payment.',
        );
      }

      await tx.query({
        text: `INSERT INTO "TenantSubscription"
          (id, "tenantId", "planId", status, "billingCycle",
           "currentPeriodStart", "currentPeriodEnd", "effectiveMaxEditors",
           "effectiveMaxStorageMb", "effectiveMaxArticles",
           "effectiveMonthlyPrice", "effectiveAnnualPrice", "effectiveCurrency",
           "createdAt", "updatedAt")
          VALUES ($1, $2, $3, 'PENDING_PAYMENT', $4, $5, $6, $7, $8, $9,
            $10, $11, $12, NOW(), NOW())`,
        values: [
          subscriptionId,
          tenantId,
          plan.id,
          dto.billingCycle,
          now,
          periodEnd,
          plan.maxEditors,
          plan.maxStorageMb,
          plan.maxArticles,
          plan.monthlyPrice,
          plan.annualPrice,
          plan.currency,
        ],
      });
      await tx.query({
        text: `INSERT INTO "SubscriptionHistory"
          (id, "tenantId", "subscriptionId", "planId", "previousPlanId",
           "previousStatus", "nextStatus", reason, "changedByUserId")
          VALUES ($1, $2, $3, $4, $5, $6, 'PENDING_PAYMENT',
            'Tenant started a Razorpay subscription checkout.', $7)`,
        values: [
          randomUUID(),
          tenantId,
          subscriptionId,
          plan.id,
          lockedCurrent?.planId ?? null,
          lockedCurrent?.status ?? null,
          actorUserId,
        ],
      });
    });

    let providerSubscriptionId: string | null = null;
    try {
      const providerSubscription = await client.subscriptions.create({
        plan_id: externalPlanId,
        total_count: 100,
        customer_notify: 1,
        notes: { tenantId, subscriptionId },
      });
      if (!providerSubscription.id || !providerSubscription.short_url) {
        throw new Error(
          'Razorpay did not return a subscription ID and checkout URL.',
        );
      }
      providerSubscriptionId = providerSubscription.id;

      await this.database.withTenantTransaction(tenantId, async (tx) => {
        await tx.query({
          text: `UPDATE "TenantSubscription"
            SET "razorpaySubscriptionId" = $2, "updatedAt" = NOW()
            WHERE id = $1 AND status = 'PENDING_PAYMENT'`,
          values: [subscriptionId, providerSubscription.id],
        });
      });

      return {
        subscriptionId,
        razorpaySubscriptionId: providerSubscription.id,
        checkoutUrl: providerSubscription.short_url,
      };
    } catch (error) {
      let cancellationError: unknown;
      if (providerSubscriptionId) {
        try {
          await client.subscriptions.cancel(providerSubscriptionId, false);
        } catch (cancelError) {
          cancellationError = cancelError;
        }
      }
      await this.database.withTenantTransaction(tenantId, async (tx) => {
        await tx.query({
          text: `UPDATE "TenantSubscription"
            SET status = 'EXPIRED', "updatedAt" = NOW()
            WHERE id = $1 AND status = 'PENDING_PAYMENT'`,
          values: [subscriptionId],
        });
      });
      if (cancellationError) {
        throw new AggregateError(
          [error, cancellationError],
          'Checkout setup failed and the new Razorpay subscription could not be cancelled.',
        );
      }
      throw error;
    }
  }

  async requestPlanChange(
    tenantId: string,
    actorUserId: string,
    dto: ChangeSubscriptionPlanDto,
  ) {
    const { plan: targetPlan, current } = await this.getCheckoutContext(
      tenantId,
      dto.planId,
    );
    if (!current || current.status !== 'ACTIVE') {
      return this.startCheckout(tenantId, actorUserId, dto);
    }
    if (current.pendingPlanId) {
      throw new ConflictException(
        'A plan change is already scheduled for this subscription.',
      );
    }
    if (
      current.planId === targetPlan.id &&
      current.billingCycle === dto.billingCycle
    ) {
      if (!current.razorpaySubscriptionId) {
        return this.startCheckout(tenantId, actorUserId, dto);
      }
      throw new BadRequestException('The requested plan is already active.');
    }

    const currentEquivalent =
      current.billingCycle === 'ANNUAL'
        ? current.currentAnnualPrice / 12
        : current.currentMonthlyPrice;
    const targetEquivalent =
      dto.billingCycle === 'ANNUAL'
        ? targetPlan.annualPrice / 12
        : targetPlan.monthlyPrice;
    if (targetEquivalent > currentEquivalent) {
      return this.startCheckout(tenantId, actorUserId, dto);
    }
    if (
      targetEquivalent === currentEquivalent &&
      current.planId === targetPlan.id &&
      !current.razorpaySubscriptionId
    ) {
      return this.startCheckout(tenantId, actorUserId, dto);
    }
    if (targetEquivalent === currentEquivalent) {
      throw new BadRequestException(
        'The requested plan has the same monthly equivalent price.',
      );
    }
    if (!current.razorpaySubscriptionId) {
      throw new ConflictException(
        'This subscription has no Razorpay recurring billing authorization. Start an upgrade checkout before scheduling a downgrade.',
      );
    }

    const client = this.requireRazorpayClient();

    const targetAmount =
      dto.billingCycle === 'ANNUAL'
        ? targetPlan.annualPrice
        : targetPlan.monthlyPrice;
    const externalPlanId =
      targetAmount > 0
        ? await this.getOrCreateRazorpayPlan(
            targetPlan,
            dto.billingCycle,
            targetAmount,
          )
        : null;

    await this.database.withTenantTransaction(tenantId, async (tx) => {
      const locked = await tx.query<CurrentSubscription>({
        text: `SELECT s.id, s."planId", s.status, s."billingCycle",
            s."currentPeriodEnd", s."razorpaySubscriptionId", s."pendingPlanId",
            s."effectiveMonthlyPrice" AS "currentMonthlyPrice",
            s."effectiveAnnualPrice" AS "currentAnnualPrice"
          FROM "TenantSubscription" s
          JOIN "Plan" p ON p.id = s."planId"
          WHERE s.id = $1 AND s."tenantId" = $2
          FOR UPDATE OF s`,
        values: [current.id, tenantId],
      });
      const row = locked.rows[0];
      if (
        !row ||
        row.status !== 'ACTIVE' ||
        row.pendingPlanId ||
        row.razorpaySubscriptionId !== current.razorpaySubscriptionId
      ) {
        throw new ConflictException(
          'The subscription changed while the plan change was being prepared.',
        );
      }
      await tx.query({
        text: `UPDATE "TenantSubscription" SET "pendingPlanId" = $2,
            "pendingBillingCycle" = $3, "pendingMonthlyPrice" = $4,
            "pendingAnnualPrice" = $5, "pendingCurrency" = $6,
            "updatedAt" = NOW()
          WHERE id = $1`,
        values: [
          current.id,
          targetPlan.id,
          dto.billingCycle,
          targetPlan.monthlyPrice,
          targetPlan.annualPrice,
          targetPlan.currency,
        ],
      });
      await tx.query({
        text: `INSERT INTO "SubscriptionHistory"
          (id, "tenantId", "subscriptionId", "planId", "previousPlanId",
           "previousStatus", "nextStatus", reason, "changedByUserId")
          VALUES ($1, $2, $3, $4, $5, 'ACTIVE', 'ACTIVE',
            'Tenant scheduled a downgrade for the next renewal.', $6)`,
        values: [
          randomUUID(),
          tenantId,
          current.id,
          targetPlan.id,
          current.planId,
          actorUserId,
        ],
      });
    });

    try {
      if (externalPlanId) {
        await client.subscriptions.update(current.razorpaySubscriptionId, {
          plan_id: externalPlanId,
          schedule_change_at: 'cycle_end',
        });
      } else {
        await client.subscriptions.cancel(current.razorpaySubscriptionId, true);
      }
    } catch (error) {
      await this.database.withTenantTransaction(tenantId, async (tx) => {
        await tx.query({
          text: `UPDATE "TenantSubscription" SET "pendingPlanId" = NULL,
              "pendingBillingCycle" = NULL, "pendingMonthlyPrice" = NULL,
              "pendingAnnualPrice" = NULL, "pendingCurrency" = NULL,
              "updatedAt" = NOW()
            WHERE id = $1 AND "pendingPlanId" = $2`,
          values: [current.id, targetPlan.id],
        });
      });
      throw error;
    }

    return {
      subscriptionId: current.id,
      pendingPlan: targetPlan,
      billingCycle: dto.billingCycle,
      effectiveAt: current.currentPeriodEnd,
    };
  }

  private async getCheckoutContext(
    tenantId: string,
    planId: string,
  ): Promise<{ plan: PlanRecord; current: CurrentSubscription | null }> {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const planResult = await tx.query<PlanRecord>({
        text: `SELECT id, name, status, "monthlyPrice", "annualPrice", currency,
            "maxEditors", "maxStorageMb", "maxArticles"
          FROM "Plan" WHERE id = $1`,
        values: [planId],
      });
      const plan = planResult.rows[0];
      if (!plan || plan.status !== 'ACTIVE') {
        throw new NotFoundException('The requested subscription plan is unavailable.');
      }
      const currentResult = await tx.query<CurrentSubscription>({
        text: `SELECT s.id, s."planId", s.status, s."billingCycle",
            s."currentPeriodEnd", s."razorpaySubscriptionId", s."pendingPlanId",
            s."effectiveMonthlyPrice" AS "currentMonthlyPrice",
            s."effectiveAnnualPrice" AS "currentAnnualPrice"
          FROM "TenantSubscription" s
          JOIN "Plan" p ON p.id = s."planId"
          WHERE s."tenantId" = $1
            AND s.status IN ('ACTIVE', 'TRIAL', 'PAST_DUE')
          ORDER BY s."createdAt" DESC LIMIT 1`,
        values: [tenantId],
      });
      return { plan, current: currentResult.rows[0] ?? null };
    });
  }

  private requireRazorpayClient() {
    const client = this.razorpayService.client;
    if (!client) {
      throw new ServiceUnavailableException(
        'Razorpay automatic billing is not configured.',
      );
    }
    return client;
  }

  private async getOrCreateRazorpayPlan(
    plan: PlanRecord,
    billingCycle: 'MONTHLY' | 'ANNUAL',
    amount: number,
  ): Promise<string> {
    const existing = await this.database.query<{
      razorpayPlanId: string;
      amount: number;
      currency: string;
    }>({
      text: `SELECT "razorpayPlanId", amount, currency FROM "RazorpayBillingPlan"
        WHERE "planId" = $1 AND "billingCycle" = $2`,
      values: [plan.id, billingCycle],
    });
    if (
      existing.rows[0]?.amount === amount &&
      existing.rows[0]?.currency === plan.currency.toUpperCase()
    ) {
      return existing.rows[0].razorpayPlanId;
    }

    const client = this.requireRazorpayClient();
    const providerPlan = await client.plans.create({
      period: billingCycle === 'ANNUAL' ? 'yearly' : 'monthly',
      interval: 1,
      item: {
        name: `${plan.name} ${billingCycle.toLowerCase()} subscription`,
        amount: amount * 100,
        currency: plan.currency.toUpperCase(),
        description: `${plan.name} news publishing subscription`,
      },
    });
    if (!providerPlan.id) {
      throw new Error('Razorpay did not return a billing plan ID.');
    }

    const stored = await this.database.query<{ razorpayPlanId: string }>({
      text: `INSERT INTO "RazorpayBillingPlan"
        (id, "planId", "billingCycle", "razorpayPlanId", amount, currency)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT ("planId", "billingCycle") DO UPDATE
          SET "razorpayPlanId" = EXCLUDED."razorpayPlanId",
              amount = EXCLUDED.amount, currency = EXCLUDED.currency,
              "updatedAt" = NOW()
        RETURNING "razorpayPlanId"`,
      values: [
        randomUUID(),
        plan.id,
        billingCycle,
        providerPlan.id,
        amount,
        plan.currency.toUpperCase(),
      ],
    });
    return stored.rows[0].razorpayPlanId;
  }

  private nextPeriodEnd(start: Date, billingCycle: 'MONTHLY' | 'ANNUAL'): Date {
    const end = new Date(start);
    const month = end.getUTCMonth();
    const day = end.getUTCDate();
    end.setUTCDate(1);
    if (billingCycle === 'ANNUAL') {
      end.setUTCFullYear(end.getUTCFullYear() + 1);
      end.setUTCMonth(month);
    } else {
      end.setUTCMonth(month + 1);
    }
    const lastDay = new Date(
      Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0),
    ).getUTCDate();
    end.setUTCDate(Math.min(day, lastDay));
    return end;
  }
}
