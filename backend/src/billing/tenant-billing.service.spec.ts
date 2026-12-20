import { describe, expect, it, vi } from 'vitest';
import type { DatabaseService } from '../database/database.service.js';
import type { RazorpayService } from './razorpay.service.js';
import { TenantBillingService } from './tenant-billing.service.js';

const targetPlan = {
  id: 'target-plan',
  name: 'Professional',
  status: 'ACTIVE',
  monthlyPrice: 500,
  annualPrice: 5000,
  currency: 'INR',
  maxEditors: 5,
  maxStorageMb: 5000,
  maxArticles: 1000,
};

const currentSubscription = {
  id: 'subscription-1',
  planId: 'current-plan',
  status: 'ACTIVE',
  billingCycle: 'MONTHLY' as const,
  currentPeriodEnd: new Date('2027-01-15T00:00:00.000Z'),
  razorpaySubscriptionId: 'provider-subscription',
  pendingPlanId: null,
  currentMonthlyPrice: 1000,
  currentAnnualPrice: 10000,
};

function createService(options: {
  current?: typeof currentSubscription;
  providerSubscriptions?: {
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
  };
}) {
  const txQuery = vi.fn(async ({ text }: { text: string }) => {
    if (text.includes('FROM "Plan" WHERE id = $1')) {
      return { rows: [targetPlan] };
    }
    if (text.includes('WHERE s.id = $1 AND s."tenantId" = $2')) {
      return { rows: options.current ? [options.current] : [] };
    }
    if (text.includes('WHERE s."tenantId" = $1')) {
      return { rows: options.current ? [options.current] : [] };
    }
    return { rows: [] };
  });
  const database = {
    query: vi.fn(async ({ text }: { text: string }) =>
      text.includes('FROM "RazorpayBillingPlan"')
        ? {
            rows: [
              {
                razorpayPlanId: 'provider-plan',
                amount: targetPlan.monthlyPrice,
                currency: targetPlan.currency,
              },
            ],
          }
        : { rows: [] },
    ),
    withTenantTransaction: vi.fn(
      async (_tenantId: string, callback: (tx: unknown) => unknown) =>
        callback({ query: txQuery }),
    ),
  };
  const providerSubscriptions = options.providerSubscriptions ?? {
    create: vi.fn(),
    update: vi.fn(),
    cancel: vi.fn(),
  };
  const provider = {
    client: {
      plans: { create: vi.fn() },
      subscriptions: providerSubscriptions,
    },
  } as unknown as RazorpayService;

  return {
    service: new TenantBillingService(
      database as unknown as DatabaseService,
      provider,
    ),
    database,
    txQuery,
    providerSubscriptions,
  };
}

describe('TenantBillingService', () => {
  it('creates a checkout and stores a pending subscription before returning the hosted URL', async () => {
    const providerSubscriptions = {
      create: vi.fn().mockResolvedValue({
        id: 'provider-subscription-new',
        short_url: 'https://checkout.example.test/subscription',
      }),
      update: vi.fn(),
      cancel: vi.fn(),
    };
    const { service, txQuery } = createService({ providerSubscriptions });

    await expect(
      service.startCheckout('tenant-1', 'user-1', {
        planId: targetPlan.id,
        billingCycle: 'MONTHLY',
      }),
    ).resolves.toMatchObject({
      razorpaySubscriptionId: 'provider-subscription-new',
      checkoutUrl: 'https://checkout.example.test/subscription',
    });

    expect(providerSubscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        plan_id: 'provider-plan',
        total_count: 100,
        notes: expect.objectContaining({ tenantId: 'tenant-1' }),
      }),
    );
    expect(txQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("'PENDING_PAYMENT'"),
      }),
    );
  });

  it('schedules a downgrade with Razorpay at the current cycle end', async () => {
    const providerSubscriptions = {
      create: vi.fn(),
      update: vi.fn().mockResolvedValue({ id: 'provider-subscription' }),
      cancel: vi.fn(),
    };
    const { service, txQuery } = createService({
      current: currentSubscription,
      providerSubscriptions,
    });

    await expect(
      service.requestPlanChange('tenant-1', 'user-1', {
        planId: targetPlan.id,
        billingCycle: 'MONTHLY',
      }),
    ).resolves.toMatchObject({
      subscriptionId: 'subscription-1',
      pendingPlan: targetPlan,
      effectiveAt: currentSubscription.currentPeriodEnd,
    });

    expect(providerSubscriptions.update).toHaveBeenCalledWith(
      'provider-subscription',
      { plan_id: 'provider-plan', schedule_change_at: 'cycle_end' },
    );
    expect(txQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('SET "pendingPlanId" = $2'),
      }),
    );
  });
});
