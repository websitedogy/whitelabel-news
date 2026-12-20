import type { DatabaseService } from '../database/database.service.js';
import { SubscriptionLifecycleService } from './subscription-lifecycle.service.js';

function createService(subscription: Record<string, unknown>) {
  const tenantUpdates: unknown[][] = [];
  const subscriptionUpdates: unknown[][] = [];
  const historyWrites: unknown[][] = [];
  const tx = {
    query: vi.fn(async (query: { text: string; values?: unknown[] }) => {
      if (query.text.includes('SELECT s.id, s."planId"')) {
        return { rows: [subscription] };
      }
      if (query.text.startsWith('UPDATE "Tenant"')) {
        tenantUpdates.push(query.values ?? []);
        return {
          rows: subscription.status === 'PAST_DUE' ? [{ id: 'tenant-a' }] : [],
        };
      }
      if (query.text.startsWith('UPDATE "TenantSubscription"')) {
        subscriptionUpdates.push(query.values ?? []);
      }
      if (query.text.includes('INSERT INTO "SubscriptionHistory"')) {
        historyWrites.push(query.values ?? []);
      }
      return { rows: [] };
    }),
  };
  const database = {
    query: vi.fn().mockResolvedValue({ rows: [{ id: 'tenant-a' }] }),
    withTenantTransaction: vi.fn(
      async (_tenantId: string, callback: (client: typeof tx) => unknown) =>
        callback(tx),
    ),
  };
  return {
    service: new SubscriptionLifecycleService(
      database as unknown as DatabaseService,
    ),
    tx,
    tenantUpdates,
    subscriptionUpdates,
    historyWrites,
  };
}

describe('SubscriptionLifecycleService', () => {
  it('starts a seven-day grace period when a paid subscription expires unpaid', async () => {
    const harness = createService({
      id: 'sub-a',
      planId: 'plan-a',
      status: 'ACTIVE',
      billingCycle: 'MONTHLY',
      currentPeriodEnd: new Date(Date.now() - 60_000),
      trialEndsAt: null,
      gracePeriodEndsAt: null,
      pendingPlanId: null,
      pendingBillingCycle: null,
      createdAt: new Date(),
      monthlyPrice: 2499,
      annualPrice: 24990,
      pendingMonthlyPrice: null,
      pendingAnnualPrice: null,
    });

    await harness.service.processDueSubscriptions();

    const update = harness.tx.query.mock.calls.find(([query]) =>
      query.text.includes(`SET status = 'PAST_DUE'`),
    );
    expect(update?.[0].values?.[0]).toBe('sub-a');
    expect(update?.[0].values?.[1]).toBeInstanceOf(Date);
    expect(harness.historyWrites[0]?.[5]).toBe('PAST_DUE');
    expect(harness.tenantUpdates).toHaveLength(0);
  });

  it('suspends the tenant when the grace period expires', async () => {
    const harness = createService({
      id: 'sub-a',
      planId: 'plan-a',
      status: 'PAST_DUE',
      billingCycle: 'MONTHLY',
      currentPeriodEnd: new Date(Date.now() - 8 * 86_400_000),
      trialEndsAt: null,
      gracePeriodEndsAt: new Date(Date.now() - 60_000),
      pendingPlanId: null,
      pendingBillingCycle: null,
      createdAt: new Date(),
      monthlyPrice: 2499,
      annualPrice: 24990,
      pendingMonthlyPrice: null,
      pendingAnnualPrice: null,
    });

    await harness.service.processDueSubscriptions();

    expect(harness.tenantUpdates).toHaveLength(1);
    expect(harness.subscriptionUpdates[0]?.[1]).toBe(true);
    expect(harness.historyWrites[0]?.[5]).toBe('SUSPENDED');
  });
});
