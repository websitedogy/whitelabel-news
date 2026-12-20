import { createHmac } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseService } from '../database/database.service.js';
import { RazorpayService } from './razorpay.service.js';

const webhookSecret = 'test-webhook-secret';

function signedPayload(payload: object) {
  const rawBody = Buffer.from(JSON.stringify(payload));
  const signature = createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');
  return { rawBody, signature };
}

function createSubscription() {
  return {
    id: 'local-subscription',
    planId: 'plan-basic',
    status: 'ACTIVE',
    billingCycle: 'MONTHLY' as const,
    currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
    razorpaySubscriptionId: 'provider-subscription',
    gracePeriodEndsAt: null,
    pendingPlanId: null,
    pendingBillingCycle: null,
    billingSuspendedTenant: false,
    effectiveMonthlyPrice: 1000,
    effectiveAnnualPrice: 10000,
    effectiveCurrency: 'INR',
    pendingMonthlyPrice: null,
    pendingAnnualPrice: null,
    pendingCurrency: null,
  };
}

describe('RazorpayService webhooks', () => {
  let database: {
    query: ReturnType<typeof vi.fn>;
    withTenantTransaction: ReturnType<typeof vi.fn>;
  };
  let txQuery: ReturnType<typeof vi.fn>;
  let service: RazorpayService;

  beforeEach(() => {
    txQuery = vi.fn(async ({ text }: { text: string }) => {
      if (text.includes('SELECT id FROM "Tenant"')) {
        return { rows: [{ id: 'tenant-1' }] };
      }
      if (text.includes('FROM "TenantSubscription" s')) {
        return { rows: [createSubscription()] };
      }
      return { rows: [] };
    });
    database = {
      query: vi.fn(async () => ({ rows: [{ id: 'webhook-event' }] })),
      withTenantTransaction: vi.fn(
        async (_tenantId: string, callback: (tx: unknown) => unknown) =>
          callback({ query: txQuery }),
      ),
    };
    const configService = {
      get: vi.fn((key: string) =>
        key === 'RAZORPAY_WEBHOOK_SECRET' ? webhookSecret : undefined,
      ),
    } as unknown as ConfigService;
    service = new RazorpayService(
      configService,
      database as unknown as DatabaseService,
    );
  });

  it('returns a duplicate for an already claimed provider event', async () => {
    database.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    const { rawBody, signature } = signedPayload({
      id: 'event-duplicate',
      event: 'payment.captured',
    });

    await expect(
      service.handleWebhook(rawBody, signature),
    ).resolves.toMatchObject({ duplicate: true, eventId: 'event-duplicate' });
    expect(database.withTenantTransaction).not.toHaveBeenCalled();
  });

  it('activates a payment only when the captured amount matches the price snapshot', async () => {
    const { rawBody, signature } = signedPayload({
      id: 'event-paid',
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'payment-1',
            amount: 100000,
            currency: 'INR',
            status: 'captured',
            notes: {
              tenantId: 'tenant-1',
              subscriptionId: 'local-subscription',
            },
          },
        },
      },
    });

    await expect(
      service.handleWebhook(rawBody, signature),
    ).resolves.toMatchObject({ duplicate: false, eventId: 'event-paid' });
    expect(txQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('UPDATE "TenantSubscription" SET status'),
      }),
    );
    expect(database.query).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(`SET status = 'PROCESSED'`),
      }),
    );
  });

  it('rejects a captured payment that differs from the subscription price snapshot', async () => {
    const { rawBody, signature } = signedPayload({
      id: 'event-wrong-amount',
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'payment-2',
            amount: 99000,
            currency: 'INR',
            status: 'captured',
            notes: {
              tenantId: 'tenant-1',
              subscriptionId: 'local-subscription',
            },
          },
        },
      },
    });

    await expect(service.handleWebhook(rawBody, signature)).rejects.toThrow(
      BadRequestException,
    );
    expect(database.query).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(`SET status = 'FAILED'`),
      }),
    );
  });

  it('records provider cancellations against the matching local subscription', async () => {
    const { rawBody, signature } = signedPayload({
      id: 'event-cancelled',
      event: 'subscription.cancelled',
      payload: {
        subscription: {
          entity: {
            id: 'provider-subscription',
            status: 'cancelled',
            notes: {
              tenantId: 'tenant-1',
              subscriptionId: 'local-subscription',
            },
          },
        },
      },
    });

    await expect(
      service.handleWebhook(rawBody, signature),
    ).resolves.toMatchObject({ duplicate: false, eventId: 'event-cancelled' });
    expect(txQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(`SET status = 'CANCELLED'`),
      }),
    );
  });
});
