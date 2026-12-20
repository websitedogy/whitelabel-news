import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Razorpay from 'razorpay';
import { DatabaseService } from '../database/database.service.js';

export interface RazorpayWebhookResult {
  received: true;
  duplicate: boolean;
  eventId: string;
  eventType: string;
}

interface RazorpayWebhookPayload {
  id?: string;
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        invoice_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        error_description?: string;
        amount_refunded?: number;
        notes?: {
          tenantId?: string;
          subscriptionId?: string;
        };
      };
    };
    subscription?: {
      entity?: {
        id?: string;
        status?: string;
        plan_id?: string;
        current_start?: number;
        current_end?: number;
        notes?: {
          tenantId?: string;
          subscriptionId?: string;
        };
      };
    };
  };
}

@Injectable()
export class RazorpayService {
  readonly client: Razorpay | null;
  private readonly webhookSecret: string | undefined;

  constructor(
    configService: ConfigService,
    private readonly database: DatabaseService,
  ) {
    const keyId = configService.get<string>('RAZORPAY_KEY_ID');
    const keySecret = configService.get<string>('RAZORPAY_KEY_SECRET');
    this.webhookSecret =
      configService.get<string>('RAZORPAY_WEBHOOK_SECRET') || undefined;

    this.client =
      keyId && keySecret
        ? new Razorpay({
            key_id: keyId,
            key_secret: keySecret,
          })
        : null;
  }

  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
    if (!this.webhookSecret) {
      throw new InternalServerErrorException(
        'Webhook verification is not configured.',
      );
    }

    if (!signature) {
      return false;
    }

    const payload =
      typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');

    return Razorpay.validateWebhookSignature(
      payload,
      signature,
      this.webhookSecret,
    );
  }

  async handleWebhook(
    rawBody: Buffer | undefined,
    signature: string | undefined,
    eventIdHeader?: string,
  ): Promise<RazorpayWebhookResult> {
    if (!rawBody || rawBody.length === 0 || !signature) {
      throw new UnauthorizedException('Missing webhook payload or signature.');
    }

    const isValid = this.verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
      throw new UnauthorizedException('Invalid webhook signature.');
    }

    const payloadHash = createHash('sha256').update(rawBody).digest('hex');

    let parsed: RazorpayWebhookPayload = {};
    try {
      parsed = JSON.parse(rawBody.toString('utf8')) as RazorpayWebhookPayload;
    } catch {
      throw new UnauthorizedException('Malformed webhook JSON payload.');
    }

    const eventType = parsed.event ?? 'unknown';
    const eventId = eventIdHeader?.trim() || parsed.id?.trim() || payloadHash;
    const paymentEntity = parsed.payload?.payment?.entity;
    const subscriptionEntity = parsed.payload?.subscription?.entity;
    const tenantNotes = [
      paymentEntity?.notes?.tenantId?.trim(),
      subscriptionEntity?.notes?.tenantId?.trim(),
    ].filter((value): value is string => Boolean(value));
    if (new Set(tenantNotes).size > 1) {
      throw new UnauthorizedException(
        'Razorpay event contains conflicting tenant references.',
      );
    }
    const tenantIdCandidate = tenantNotes[0] ?? null;
    const subscriptionIdCandidate =
      paymentEntity?.notes?.subscriptionId?.trim() ||
      subscriptionEntity?.notes?.subscriptionId?.trim() ||
      null;

    const claimed = await this.claimWebhookEvent(
      eventId,
      eventType,
      payloadHash,
      tenantIdCandidate,
    );
    if (!claimed) {
      return {
        received: true,
        duplicate: true,
        eventId,
        eventType,
      };
    }

    try {
      if (
        tenantIdCandidate &&
        (paymentEntity?.id || subscriptionEntity?.id)
      ) {
        const replacedProviderIds =
          await this.database.withTenantTransaction(
            tenantIdCandidate,
            async (tx) => {
              const tenant = await tx.query<{ id: string }>({
                text: `SELECT id FROM "Tenant" WHERE id = $1`,
                values: [tenantIdCandidate],
              });
              if (!tenant.rows[0]) {
                return [];
              }

              const subscriptionResult =
                subscriptionIdCandidate || subscriptionEntity?.id
                  ? await tx.query<{
                      id: string;
                      planId: string;
                      status: string;
                      billingCycle: 'MONTHLY' | 'ANNUAL';
                      currentPeriodEnd: Date;
                      razorpaySubscriptionId: string | null;
                      gracePeriodEndsAt: Date | null;
                      pendingPlanId: string | null;
                      pendingBillingCycle: 'MONTHLY' | 'ANNUAL' | null;
                      billingSuspendedTenant: boolean;
                      effectiveMonthlyPrice: number;
                      effectiveAnnualPrice: number;
                      effectiveCurrency: string;
                      pendingMonthlyPrice: number | null;
                      pendingAnnualPrice: number | null;
                      pendingCurrency: string | null;
                    }>({
                      text: `SELECT s.id, s."planId", s.status,
                          s."billingCycle", s."currentPeriodEnd",
                          s."razorpaySubscriptionId", s."gracePeriodEndsAt",
                          s."pendingPlanId", s."pendingBillingCycle",
                          s."billingSuspendedTenant",
                          s."effectiveMonthlyPrice", s."effectiveAnnualPrice",
                          s."effectiveCurrency", s."pendingMonthlyPrice",
                          s."pendingAnnualPrice", s."pendingCurrency"
                        FROM "TenantSubscription" s
                        WHERE s."tenantId" = $1
                          AND (($2::text IS NOT NULL AND s.id = $2)
                            OR ($3::text IS NOT NULL
                              AND s."razorpaySubscriptionId" = $3))
                        ORDER BY s."createdAt" DESC LIMIT 1
                        FOR UPDATE OF s`,
                      values: [
                        tenantIdCandidate,
                        subscriptionIdCandidate,
                        subscriptionEntity?.id ?? null,
                      ],
                    })
                  : { rows: [] };
              const subscription = subscriptionResult.rows[0];
              if (
                subscriptionIdCandidate &&
                !subscription
              ) {
                throw new UnauthorizedException(
                  'Razorpay event references an unknown tenant subscription.',
                );
              }

              if (
                subscription?.razorpaySubscriptionId &&
                subscriptionEntity?.id &&
                subscription.razorpaySubscriptionId !== subscriptionEntity.id
              ) {
                throw new UnauthorizedException(
                  'Razorpay subscription does not match the tenant subscription.',
                );
              }

              const mappedStatus =
                eventType === 'payment.captured' ||
                paymentEntity?.status === 'captured'
                  ? 'SUCCEEDED'
                  : eventType === 'payment.failed' ||
                      paymentEntity?.status === 'failed'
                    ? 'FAILED'
                    : eventType.startsWith('refund.')
                      ? 'REFUNDED'
                      : 'PENDING';
              const amountWhole = Math.round(
                (paymentEntity?.amount ?? 0) / 100,
              );
              const refundedWhole = Math.round(
                (paymentEntity?.amount_refunded ?? 0) / 100,
              );

              if (paymentEntity?.id) {
                await tx.query({
                  text: `INSERT INTO "PaymentTransaction"
                    (id, "tenantId", "subscriptionId", amount, currency, status,
                     provider, "razorpayPaymentId", "razorpayOrderId",
                     "razorpayInvoiceId", "invoiceNumber", "referenceId",
                     "failureReason", "refundStatus", "refundedAmount", "paidAt")
                    VALUES ($1, $2, $3, $4, $5, $6, 'RAZORPAY', $7, $8, $9,
                      $10, $11, $12, $13, $14, $15)
                    ON CONFLICT ("razorpayPaymentId") DO UPDATE SET
                      status = EXCLUDED.status,
                      "failureReason" = EXCLUDED."failureReason",
                      "refundStatus" = COALESCE(EXCLUDED."refundStatus",
                        "PaymentTransaction"."refundStatus"),
                      "refundedAmount" = CASE WHEN EXCLUDED."refundedAmount" > 0
                        THEN EXCLUDED."refundedAmount"
                        ELSE "PaymentTransaction"."refundedAmount" END,
                      "paidAt" = COALESCE(EXCLUDED."paidAt",
                        "PaymentTransaction"."paidAt"),
                      "updatedAt" = NOW()
                    WHERE "PaymentTransaction"."tenantId" = EXCLUDED."tenantId"`,
                  values: [
                    randomUUID(),
                    tenantIdCandidate,
                    subscription?.id ?? null,
                    amountWhole,
                    paymentEntity.currency?.toUpperCase() || 'INR',
                    mappedStatus,
                    paymentEntity.id,
                    paymentEntity.order_id ?? null,
                    paymentEntity.invoice_id ?? null,
                    paymentEntity.invoice_id
                      ? `INV-${paymentEntity.invoice_id}`
                      : null,
                    eventId,
                    paymentEntity.error_description ?? null,
                    mappedStatus === 'REFUNDED' ? 'PROCESSED' : null,
                    refundedWhole,
                    mappedStatus === 'SUCCEEDED' ? new Date() : null,
                  ],
                });
              }

              if (!subscription) {
                return [];
              }

              if (
                eventType === 'subscription.cancelled' &&
                subscriptionEntity?.status === 'cancelled'
              ) {
                await tx.query({
                  text: `UPDATE "TenantSubscription" SET status = 'CANCELLED',
                      "cancelledAt" = NOW(), "pendingPlanId" = NULL,
                      "pendingBillingCycle" = NULL, "pendingMonthlyPrice" = NULL,
                      "pendingAnnualPrice" = NULL, "pendingCurrency" = NULL,
                      "updatedAt" = NOW()
                    WHERE id = $1 AND status <> 'CANCELLED'`,
                  values: [subscription.id],
                });
                await this.recordSubscriptionHistory(
                  tx,
                  tenantIdCandidate,
                  subscription.id,
                  subscription.planId,
                  subscription.status,
                  'CANCELLED',
                  'Razorpay subscription was cancelled.',
                );
                return [];
              }

              const paymentSucceeded =
                mappedStatus === 'SUCCEEDED' ||
                (eventType === 'subscription.activated' &&
                  subscriptionEntity?.status === 'active') ||
                (eventType === 'subscription.charged' &&
                  subscriptionEntity?.status === 'active');
              const paymentFailed =
                eventType === 'payment.failed' ||
                eventType === 'subscription.halted';
              const nextProviderPlan = subscription.pendingPlanId
                ? await tx.query<{ razorpayPlanId: string }>({
                    text: `SELECT "razorpayPlanId" FROM "RazorpayBillingPlan"
                      WHERE "planId" = $1 AND "billingCycle" = $2`,
                    values: [
                      subscription.pendingPlanId,
                      subscription.pendingBillingCycle,
                    ],
                  })
                : { rows: [] };
              const applyPendingChange =
                Boolean(subscription.pendingPlanId) &&
                (subscription.currentPeriodEnd.getTime() <= Date.now() ||
                  Boolean(
                    subscriptionEntity?.plan_id &&
                      subscriptionEntity.plan_id ===
                        nextProviderPlan.rows[0]?.razorpayPlanId,
                  ));

              if (paymentSucceeded && paymentEntity?.amount !== undefined) {
                const expectedAmount =
                  applyPendingChange &&
                  subscription.pendingBillingCycle &&
                  subscription.pendingPlanId
                    ? subscription.pendingBillingCycle === 'ANNUAL'
                      ? subscription.pendingAnnualPrice
                      : subscription.pendingMonthlyPrice
                    : subscription.billingCycle === 'ANNUAL'
                    ? subscription.effectiveAnnualPrice
                    : subscription.effectiveMonthlyPrice;
                const expectedCurrency =
                  applyPendingChange
                    ? subscription.pendingCurrency
                    : subscription.effectiveCurrency;
                if (
                  expectedAmount === null ||
                  paymentEntity.amount !== expectedAmount * 100 ||
                  (paymentEntity.currency &&
                    expectedCurrency &&
                    paymentEntity.currency.toUpperCase() !==
                      expectedCurrency.toUpperCase())
                ) {
                  throw new BadRequestException(
                    'Razorpay payment amount does not match the subscription plan.',
                  );
                }
              }

              if (
                paymentFailed &&
                ['ACTIVE', 'TRIAL'].includes(subscription.status)
              ) {
                await tx.query({
                  text: `UPDATE "TenantSubscription" SET status = 'PAST_DUE',
                      "gracePeriodEndsAt" = NOW() + INTERVAL '7 days',
                      "updatedAt" = NOW()
                    WHERE id = $1 AND status IN ('ACTIVE', 'TRIAL')`,
                  values: [subscription.id],
                });
                await this.recordSubscriptionHistory(
                  tx,
                  tenantIdCandidate,
                  subscription.id,
                  subscription.planId,
                  subscription.status,
                  'PAST_DUE',
                  'Razorpay renewal failed; payment grace period started.',
                );
              }

              if (!paymentSucceeded) {
                return [];
              }

              const nextPlanId = applyPendingChange
                ? subscription.pendingPlanId!
                : subscription.planId;
              const nextCycle = applyPendingChange
                ? subscription.pendingBillingCycle!
                : subscription.billingCycle;
              const nextPlanLimits = applyPendingChange
                ? await tx.query<{
                    maxEditors: number;
                    maxStorageMb: number;
                    maxArticles: number | null;
                    monthlyPrice: number;
                    annualPrice: number;
                    currency: string;
                  }>({
                    text: `SELECT "maxEditors", "maxStorageMb", "maxArticles",
                        "monthlyPrice", "annualPrice", currency
                        FROM "Plan" WHERE id = $1`,
                    values: [nextPlanId],
                  })
                : null;
              const nextPlan = nextPlanLimits?.rows[0];
              const now = new Date();
              const currentPeriodStart =
                subscriptionEntity?.current_start &&
                subscriptionEntity.current_start > 0
                  ? new Date(subscriptionEntity.current_start * 1000)
                  : now;
              const currentPeriodEnd =
                subscriptionEntity?.current_end &&
                subscriptionEntity.current_end > 0
                  ? new Date(subscriptionEntity.current_end * 1000)
                  : this.nextPeriodEnd(currentPeriodStart, nextCycle);

              const replaced = await tx.query<{
                id: string;
                planId: string;
                status: string;
                razorpaySubscriptionId: string | null;
              }>({
                text: `SELECT id, "planId", status, "razorpaySubscriptionId"
                  FROM "TenantSubscription"
                  WHERE "tenantId" = $1 AND id <> $2
                    AND status IN ('ACTIVE', 'TRIAL', 'PAST_DUE')
                  FOR UPDATE`,
                values: [tenantIdCandidate, subscription.id],
              });
              const replacements: string[] = [];
              for (const previous of replaced.rows) {
                await tx.query({
                  text: `UPDATE "TenantSubscription" SET status = 'CANCELLED',
                      "cancelledAt" = NOW(), "replacedBySubscriptionId" = $2,
                      "updatedAt" = NOW()
                    WHERE id = $1`,
                  values: [previous.id, subscription.id],
                });
                await this.recordSubscriptionHistory(
                  tx,
                  tenantIdCandidate,
                  previous.id,
                  previous.planId,
                  previous.status,
                  'CANCELLED',
                  'Replaced by a paid subscription.',
                );
                if (
                  previous.razorpaySubscriptionId &&
                  previous.razorpaySubscriptionId !== subscriptionEntity?.id
                ) {
                  replacements.push(previous.razorpaySubscriptionId);
                }
              }

              await tx.query({
                text: `UPDATE "TenantSubscription" SET status = 'ACTIVE',
                    "trialEndsAt" = NULL, "currentPeriodStart" = $2,
                    "currentPeriodEnd" = $3, "gracePeriodEndsAt" = NULL,
                    "suspendedAt" = NULL,
                    "razorpaySubscriptionId" =
                      COALESCE($4, "razorpaySubscriptionId"),
                    "planId" = $5, "billingCycle" = $6,
                    "effectiveMaxEditors" = COALESCE($7,
                      "effectiveMaxEditors"),
                    "effectiveMaxStorageMb" = COALESCE($8,
                      "effectiveMaxStorageMb"),
                    "effectiveMaxArticles" = CASE WHEN $9::boolean
                      THEN $10 ELSE "effectiveMaxArticles" END,
                    "effectiveMonthlyPrice" = CASE WHEN $9::boolean
                      THEN $11 ELSE "effectiveMonthlyPrice" END,
                    "effectiveAnnualPrice" = CASE WHEN $9::boolean
                      THEN $12 ELSE "effectiveAnnualPrice" END,
                    "effectiveCurrency" = CASE WHEN $9::boolean
                      THEN $13 ELSE "effectiveCurrency" END,
                    "pendingPlanId" = CASE WHEN $9::boolean
                      THEN NULL ELSE "pendingPlanId" END,
                    "pendingBillingCycle" = CASE WHEN $9::boolean
                      THEN NULL ELSE "pendingBillingCycle" END,
                    "pendingMonthlyPrice" = CASE WHEN $9::boolean
                      THEN NULL ELSE "pendingMonthlyPrice" END,
                    "pendingAnnualPrice" = CASE WHEN $9::boolean
                      THEN NULL ELSE "pendingAnnualPrice" END,
                    "pendingCurrency" = CASE WHEN $9::boolean
                      THEN NULL ELSE "pendingCurrency" END,
                    "updatedAt" = NOW()
                  WHERE id = $1`,
                values: [
                  subscription.id,
                  currentPeriodStart,
                  currentPeriodEnd,
                  subscriptionEntity?.id ?? null,
                  nextPlanId,
                  nextCycle,
                  nextPlan?.maxEditors ?? null,
                  nextPlan?.maxStorageMb ?? null,
                  applyPendingChange,
                  nextPlan?.maxArticles ?? null,
                  nextPlan?.monthlyPrice ?? null,
                  nextPlan?.annualPrice ?? null,
                  nextPlan?.currency ?? null,
                ],
              });
              await this.recordSubscriptionHistory(
                tx,
                tenantIdCandidate,
                subscription.id,
                nextPlanId,
                subscription.status,
                'ACTIVE',
                applyPendingChange
                  ? 'Scheduled plan change applied after successful renewal.'
                  : 'Razorpay payment confirmed; subscription activated or renewed.',
              );

              if (subscription.billingSuspendedTenant) {
                await tx.query({
                  text: `UPDATE "Tenant" SET status = 'ACTIVE', "updatedAt" = NOW()
                    WHERE id = $1 AND status = 'SUSPENDED'`,
                  values: [tenantIdCandidate],
                });
                await tx.query({
                  text: `UPDATE "TenantSubscription"
                    SET "billingSuspendedTenant" = FALSE WHERE id = $1`,
                  values: [subscription.id],
                });
              }

              const previouslyReplaced = await tx.query<{
                razorpaySubscriptionId: string;
              }>({
                text: `SELECT "razorpaySubscriptionId" FROM "TenantSubscription"
                  WHERE "tenantId" = $1 AND "replacedBySubscriptionId" = $2
                    AND "razorpaySubscriptionId" IS NOT NULL`,
                values: [tenantIdCandidate, subscription.id],
              });
              return [
                ...replacements,
                ...previouslyReplaced.rows.map(
                  (row) => row.razorpaySubscriptionId,
                ),
              ];
            },
          );

        for (const replacedId of new Set(replacedProviderIds)) {
          await this.cancelReplacedSubscription(replacedId);
        }
      }

      await this.database.query({
        text: `UPDATE "WebhookEvent" SET status = 'PROCESSED',
            "processedAt" = NOW()
          WHERE provider = 'RAZORPAY' AND "eventId" = $1`,
        values: [eventId],
      });
    } catch (error) {
      await this.database.query({
        text: `UPDATE "WebhookEvent" SET status = 'FAILED',
            "processedAt" = NOW()
          WHERE provider = 'RAZORPAY' AND "eventId" = $1`,
        values: [eventId],
      });
      throw error;
    }

    return {
      received: true,
      duplicate: false,
      eventId,
      eventType,
    };
  }

  private async claimWebhookEvent(
    eventId: string,
    eventType: string,
    payloadHash: string,
    tenantId: string | null,
  ): Promise<boolean> {
    const inserted = await this.database.query<{ id: string }>({
      text: `INSERT INTO "WebhookEvent"
        (id, provider, "eventId", "eventType", "payloadHash", "tenantId", status)
        VALUES ($1, 'RAZORPAY', $2, $3, $4, $5, 'PROCESSING')
        ON CONFLICT ("provider", "eventId") DO NOTHING
        RETURNING id`,
      values: [randomUUID(), eventId, eventType, payloadHash, tenantId],
    });
    if (inserted.rows[0]) {
      return true;
    }

    const reclaimed = await this.database.query<{ id: string }>({
      text: `UPDATE "WebhookEvent" SET status = 'PROCESSING',
          "processedAt" = NOW(), "payloadHash" = $2
        WHERE provider = 'RAZORPAY' AND "eventId" = $1
          AND (status = 'FAILED'
            OR (status = 'PROCESSING'
              AND "processedAt" < NOW() - INTERVAL '5 minutes'))
        RETURNING id`,
      values: [eventId, payloadHash],
    });
    if (reclaimed.rows[0]) {
      return true;
    }
    return false;
  }

  private async cancelReplacedSubscription(
    razorpaySubscriptionId: string,
  ): Promise<void> {
    if (!this.client) {
      throw new InternalServerErrorException(
        'Razorpay API credentials are required to cancel a replaced subscription.',
      );
    }
    try {
      await this.client.subscriptions.cancel(razorpaySubscriptionId, false);
    } catch (error) {
      const current = await this.client.subscriptions.fetch(
        razorpaySubscriptionId,
      );
      if (!['cancelled', 'completed'].includes(current.status)) {
        throw error;
      }
    }
  }

  private async recordSubscriptionHistory(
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

  private nextPeriodEnd(start: Date, billingCycle: 'MONTHLY' | 'ANNUAL'): Date {
    const end = new Date(start);
    const day = end.getUTCDate();
    const month = end.getUTCMonth();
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
