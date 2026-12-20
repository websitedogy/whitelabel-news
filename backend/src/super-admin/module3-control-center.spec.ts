import 'reflect-metadata';
import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { AuditService } from '../auth/audit.service.js';
import { AuthGuard } from '../auth/auth.guard.js';
import type { CorsOriginService } from '../auth/cors-origin.service.js';
import type { CustomDomainService } from '../auth/custom-domain.service.js';
import { createAccessToken } from '../auth/native-auth-crypto.js';
import {
  PLATFORM_ROLES_KEY,
  type PlatformRoleType,
} from '../auth/platform-roles.decorator.js';
import type { AuthenticatedRequest } from '../auth/tenant.middleware.js';
import { BillingManagementService } from '../billing/billing-management.service.js';
import type { RazorpayService } from '../billing/razorpay.service.js';
import { SuperAdminBillingController } from '../billing/super-admin-billing.controller.js';
import type { DatabaseService } from '../database/database.service.js';
import { DomainManagementController } from '../domains/domains.controller.js';
import { DomainManagementService } from '../domains/domains.service.js';
import type { ResendService } from '../email/resend.service.js';
import type { HealthService } from '../health/health.service.js';
import { SystemHealthController } from '../health/system-health.controller.js';
import { SystemHealthService } from '../health/system-health.service.js';
import { PlanManagementController } from '../plans/plans.controller.js';
import { PlanManagementService } from '../plans/plans.service.js';
import { PlatformSettingsController } from '../platform-settings/platform-settings.controller.js';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service.js';
import type { R2Service } from '../storage/r2.service.js';
import { StorageMonitoringController } from '../storage/storage-monitoring.controller.js';
import { StorageMonitoringService } from '../storage/storage-monitoring.service.js';
import { SubscriptionController } from '../subscriptions/subscriptions.controller.js';
import { SubscriptionService } from '../subscriptions/subscriptions.service.js';
import { SuperAdminController } from './super-admin.controller.js';

function createContext(
  request: AuthenticatedRequest,
  meta: { platformRoles?: PlatformRoleType[] } = {},
): ExecutionContext {
  const handler = () => {};
  class TestCtrl {}
  if (meta.platformRoles) {
    Reflect.defineMetadata(PLATFORM_ROLES_KEY, meta.platformRoles, TestCtrl);
  }
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => handler,
    getClass: () => TestCtrl,
  } as unknown as ExecutionContext;
}

describe('Module 3: Super Admin Control Center Unit & Security Tests', () => {
  it('enforces @PlatformRoles("PLATFORM_SUPER_ADMIN") metadata on every Super Admin controller', () => {
    const controllers = [
      SuperAdminController,
      PlanManagementController,
      SubscriptionController,
      SuperAdminBillingController,
      DomainManagementController,
      StorageMonitoringController,
      PlatformSettingsController,
      SystemHealthController,
    ];

    for (const Ctrl of controllers) {
      const roles = Reflect.getMetadata(PLATFORM_ROLES_KEY, Ctrl) as
        | PlatformRoleType[]
        | undefined;
      expect(roles).toEqual(['PLATFORM_SUPER_ADMIN']);
    }
  });

  it('blocks TENANT_ADMIN and unauthenticated users from PLATFORM_SUPER_ADMIN routes in AuthGuard', async () => {
    const secret = 'module3-test-auth-secret';
    const guard = new AuthGuard(
      new Reflector(),
      {
        query: async ({ text }: { text: string }) => {
          if (text.includes('FROM "AuthSession"')) {
            return {
              rows: [
                {
                  id: 'sess_admin_1',
                  userId: 'usr_admin_1',
                  expiresAt: new Date(Date.now() + 60_000),
                  revokedAt: null,
                  platformRole: 'NONE',
                  status: 'ACTIVE',
                  deletedAt: null,
                },
              ],
            };
          }
          return { rows: [] };
        },
      } as unknown as DatabaseService,
      new ConfigService({ AUTH_ACCESS_TOKEN_SECRET: secret }),
    );

    const req = {
      header: (name: string) =>
        name.toLowerCase() === 'authorization'
          ? `Bearer ${createAccessToken('usr_admin_1', 'sess_admin_1', secret)}`
          : undefined,
    } as unknown as AuthenticatedRequest;

    await expect(
      guard.canActivate(
        createContext(req, { platformRoles: ['PLATFORM_SUPER_ADMIN'] }),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('PlanManagementService & SubscriptionService preserve snapshotted tenant limits unless explicitly overridden', async () => {
    const auditActions: string[] = [];
    const historyInserts: unknown[][] = [];
    let updatedSubPayload: Record<string, unknown> | null = null;

    const existingPlan = {
      id: 'plan_starter',
      name: 'Starter',
      slug: 'starter',
      description: 'Original starter',
      monthlyPrice: 2499,
      annualPrice: 24990,
      maxEditors: 10,
      maxStorageMb: 10240,
      maxArticles: 2500,
      mediaUploadLimitMb: 15,
      features: [],
      status: 'ACTIVE',
    };

    const newProPlan = {
      id: 'plan_pro',
      name: 'Professional',
      slug: 'professional',
      monthlyPrice: 7999,
      annualPrice: 79990,
      maxEditors: 35,
      maxStorageMb: 51200,
      maxArticles: 25000,
      mediaUploadLimitMb: 50,
      status: 'ACTIVE',
    };

    const tx = {
      query: async ({ text, values = [] }: { text: string; values?: unknown[] }) => {
        if (text.includes('SELECT * FROM "Plan" WHERE id = $1')) {
          return {
            rows: [values[0] === 'plan_pro' ? newProPlan : existingPlan],
          };
        }
        if (text.startsWith('UPDATE "Plan"')) {
          return {
            rows: [
              {
                ...existingPlan,
                maxEditors: values[5],
                maxStorageMb: values[6],
              },
            ],
          };
        }
        if (text.includes('FROM "TenantSubscription" s JOIN "Plan"')) {
          return {
            rows: [
              {
                id: 'sub_1',
                tenantId: 'ten_1',
                planId: existingPlan.id,
                status: 'ACTIVE',
                billingCycle: 'MONTHLY',
                trialEndsAt: null,
                cancelledAt: null,
                suspendedAt: null,
                effectiveMaxEditors: 10,
                effectiveMaxStorageMb: 10240,
                effectiveMaxArticles: 2500,
                plan: existingPlan,
              },
            ],
          };
        }
        if (text.startsWith('UPDATE "TenantSubscription"')) {
          updatedSubPayload = {
            planId: values[1],
            status: values[2],
            effectiveMaxEditors: values[7],
            effectiveMaxStorageMb: values[8],
            effectiveMaxArticles: values[9],
          };
          return {
            rows: [
              {
                id: 'sub_1',
                tenantId: 'ten_1',
                ...updatedSubPayload,
              },
            ],
          };
        }
        if (text.includes('FROM "Tenant" t')) {
          return {
            rows: [{ id: 'ten_1', name: 'News A', slug: 'news-a' }],
          };
        }
        if (text.startsWith('INSERT INTO "SubscriptionHistory"')) {
          historyInserts.push(values);
          return { rows: [] };
        }
        if (text.startsWith('INSERT INTO "AuditLog"')) {
          auditActions.push(
            String(text.includes("'Plan'") ? values[2] : values[3]),
          );
          return { rows: [] };
        }
        return { rows: [] };
      },
    };

    const databaseMock = {
      withPlatformAdminTransaction: async (
        _actorId: string,
        fn: (client: typeof tx) => Promise<unknown>,
      ) => fn(tx),
    } as unknown as DatabaseService;

    const plansService = new PlanManagementService(databaseMock);
    const updatedPlan = await plansService.updatePlan('sa_1', 'plan_starter', {
      maxEditors: 20,
      maxStorageMb: 20480,
    });
    expect(updatedPlan.maxEditors).toBe(20);
    expect(auditActions[0]).toBe('PLAN_UPDATED');

    const subService = new SubscriptionService(databaseMock);
    await subService.updateSubscription('sa_1', 'sub_1', {
      planId: 'plan_pro',
      reason: 'Upgrade keeping legacy limits',
    });

    expect(updatedSubPayload).toMatchObject({
      planId: 'plan_pro',
      effectiveMaxEditors: 10,
      effectiveMaxStorageMb: 10240,
      effectiveMaxArticles: 2500,
    });
    expect(historyInserts).toHaveLength(1);
    expect(auditActions[1]).toBe('SUBSCRIPTION_UPDATED');

    await subService.updateSubscription('sa_1', 'sub_1', {
      planId: 'plan_pro',
      applyNewPlanLimits: true,
      reason: 'Apply Pro limits explicitly',
    });
    expect(updatedSubPayload).toMatchObject({
      effectiveMaxEditors: 35,
      effectiveMaxStorageMb: 51200,
      effectiveMaxArticles: 25000,
    });
  });

  it('BillingManagementService computes accurate revenue/refunds and rejects live sync when Razorpay is unconfigured', async () => {
    const tx = {
      query: async ({ text }: { text: string }) => {
        if (text.includes('FROM "PaymentTransaction"')) {
          return {
            rows: [
              {
                id: 'pay_1',
                amount: 7999,
                refundedAmount: 0,
                status: 'SUCCEEDED',
                paidAt: new Date(),
                createdAt: new Date(),
              },
              {
                id: 'pay_2',
                amount: 2499,
                refundedAmount: 500,
                status: 'FAILED',
                paidAt: null,
                createdAt: new Date(),
              },
              {
                id: 'pay_3',
                amount: 1000,
                refundedAmount: 0,
                status: 'PENDING',
                paidAt: null,
                createdAt: new Date(),
              },
            ],
          };
        }
        return { rows: [] };
      },
    };

    const billing = new BillingManagementService(
      {
        withPlatformAdminTransaction: async (
          _id: string,
          fn: (client: typeof tx) => Promise<unknown>,
        ) => fn(tx),
      } as unknown as DatabaseService,
      { client: null } as unknown as RazorpayService,
      { recordPlatformEvent: async () => undefined } as unknown as AuditService,
    );

    const summary = await billing.getSummary('sa_1');
    expect(summary.razorpayConfigured).toBe(false);
    expect(summary.summary.totalCollectedRevenue).toBe(7999);
    expect(summary.summary.failedCount).toBe(1);
    expect(summary.summary.pendingCount).toBe(1);
    expect(summary.summary.refundedAmount).toBe(500);

    await expect(
      billing.syncPaymentFromRazorpay('sa_1', {
        tenantId: 'ten_1',
        razorpayPaymentId: 'pay_ABC123',
      }),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('DomainManagementService blocks fake domain verification when DNS TXT check fails and invalidates CORS cache on success', async () => {
    const historyStatuses: string[] = [];
    let corsInvalidations = 0;

    const domainRow = {
      id: 'dom_1',
      tenantId: 'ten_1',
      domain: 'news.acme.test',
      type: 'CUSTOM',
      status: 'PENDING',
      isPrimary: false,
      dnsTxtToken: 'tok_123',
      verificationStatus: 'PENDING_DNS',
      routingStatus: 'PENDING',
      sslStatus: 'PENDING',
      challengeExpiresAt: new Date(Date.now() + 86_400_000),
      verifiedAt: null as Date | null,
      expiresAt: null as Date | null,
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };

    const tx = {
      query: async ({ text, values = [] }: { text: string; values?: unknown[] }) => {
        if (text.includes('SELECT * FROM "TenantDomain" WHERE id = $1')) {
          return { rows: [{ ...domainRow }] };
        }
        if (text.includes('UPDATE "TenantDomain" SET "verificationStatus" = $2')) {
          domainRow.verificationStatus = String(values[1]);
          return { rows: [{ ...domainRow }] };
        }
        if (text.includes('UPDATE "TenantDomain" SET "verificationStatus" = \'VERIFIED\'')) {
          domainRow.verificationStatus = 'VERIFIED';
          domainRow.verifiedAt = values[1] as Date;
          domainRow.expiresAt = values[2] as Date;
          return { rows: [{ ...domainRow }] };
        }
        if (text.includes('UPDATE "TenantDomain" SET status = $2')) {
          domainRow.status = String(values[1]);
          return { rows: [{ ...domainRow }] };
        }
        if (text.startsWith('INSERT INTO "DomainVerificationHistory"')) {
          if (text.includes('\'VERIFIED\'')) {
            historyStatuses.push('VERIFIED');
          } else {
            historyStatuses.push(String(values[3]));
          }
          return { rows: [] };
        }
        return { rows: [] };
      },
    };

    const databaseMock = {
      withPlatformAdminTransaction: async (
        _id: string,
        fn: (client: typeof tx) => Promise<unknown>,
      ) => fn(tx),
    } as unknown as DatabaseService;

    const customDomainFailMock = {
      verifyDomainRecordOwnership: async () => {
        throw new BadRequestException('DNS TXT token not found.');
      },
    } as unknown as CustomDomainService;

    const corsMock = {
      invalidateDomainCache: async () => {
        corsInvalidations += 1;
      },
    } as unknown as CorsOriginService;

    const auditMock = {
      recordPlatformEvent: async () => undefined,
    } as unknown as AuditService;

    const failingDomainService = new DomainManagementService(
      databaseMock,
      customDomainFailMock,
      corsMock,
      auditMock,
    );

    await expect(
      failingDomainService.verifyDomain('sa_1', 'dom_1'),
    ).rejects.toThrow(BadRequestException);
    expect(historyStatuses[0]).toBe('DNS_FAILED');
    expect(corsInvalidations).toBe(0);

    const customDomainOkMock = {
      verifyDomainRecordOwnership: async () => ({
        verifiedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        sslReadiness: 'PENDING',
      }),
    } as unknown as CustomDomainService;

    const passingDomainService = new DomainManagementService(
      databaseMock,
      customDomainOkMock,
      corsMock,
      auditMock,
    );

    const verified = await passingDomainService.verifyDomain('sa_1', 'dom_1');
    expect(verified.domain.verificationStatus).toBe('VERIFIED');
    await expect(
      passingDomainService.updateDomainStatus('sa_1', 'dom_1', 'ACTIVE'),
    ).rejects.toThrow(BadRequestException);
    await passingDomainService.updateDomainStatus('sa_1', 'dom_1', 'SUSPENDED');
    expect(corsInvalidations).toBe(1);
    expect(historyStatuses).toEqual(['DNS_FAILED', 'VERIFIED']);
  });

  it('StorageMonitoringService returns UNCONFIGURED when R2 missing and scans real R2 prefixes when configured', async () => {
    const snapshotsCreated: Array<{
      tenantId: string;
      objectCount: number;
      usedBytes: number;
    }> = [];

    const databaseMock = {
      withPlatformAdminTransaction: async (
        _id: string,
        fn: (tx: {
          query: (cfg: { text: string }) => Promise<{ rows: unknown[] }>;
        }) => Promise<unknown>,
      ) =>
        fn({
          query: async ({ text }: { text: string }) => {
            if (text.includes('LEFT JOIN LATERAL')) {
              return {
                rows: [
                  {
                    id: 'ten_1',
                    name: 'Tenant One',
                    slug: 'tenant-one',
                    status: 'ACTIVE',
                    effectiveMaxStorageMb: null,
                    planName: null,
                    usedBytes: null,
                    objectCount: null,
                    recordedAt: null,
                  },
                ],
              };
            }
            return {
              rows: [{ id: 'ten_1', name: 'Tenant One' }],
            };
          },
        }),
      withTenantTransaction: async (
        _tenantId: string,
        fn: (tx: {
          query: (cfg: { text: string; values?: unknown[] }) => Promise<{ rows: unknown[] }>;
        }) => Promise<unknown>,
      ) =>
        fn({
          query: async ({
            text,
            values = [],
          }: {
            text: string;
            values?: unknown[];
          }) => {
            if (text.startsWith('INSERT INTO "StorageUsageSnapshot"')) {
              snapshotsCreated.push({
                tenantId: String(values[1]),
                objectCount: Number(values[2]),
                usedBytes: Number(values[3]),
              });
            }
            return { rows: [] };
          },
        }),
    } as unknown as DatabaseService;

    const unconfiguredStorage = new StorageMonitoringService(databaseMock, {
      client: null,
      bucketName: null,
    } as unknown as R2Service);

    const overview = await unconfiguredStorage.getStorageOverview('sa_1');
    expect(overview.r2Configured).toBe(false);
    expect(overview.integrationStatus).toBe('UNCONFIGURED');
    await expect(
      unconfiguredStorage.scanAllTenantsFromR2('sa_1'),
    ).rejects.toThrow(ServiceUnavailableException);

    const configuredStorage = new StorageMonitoringService(
      databaseMock,
      {
        client: {},
        bucketName: 'news-media-prod',
        listTenantBucketUsage: async (tenantId: string) => ({
          tenantId,
          objectCount: 42,
          usedBytes: 12_345_678,
        }),
      } as unknown as R2Service,
      { recordPlatformEvent: async () => undefined } as unknown as AuditService,
    );

    const scanResult = await configuredStorage.scanAllTenantsFromR2('sa_1');
    expect(scanResult.scannedCount).toBe(1);
    expect(snapshotsCreated).toEqual([
      { tenantId: 'ten_1', objectCount: 42, usedBytes: 12_345_678 },
    ]);
  });

  it('SystemHealthService inspects 9 integrations and queue counts without leaking secrets or connection strings', async () => {
    const configValues: Record<string, string> = {
      DATABASE_URL: 'postgresql://supersecret:password@db.internal:5432/prod',
      REDIS_URL: 'redis://:redis_secret_token@redis.internal:6379',
      SENTRY_DSN: 'https://publicKey@o123.ingest.sentry.io/456',
      AXIOM_TOKEN: 'xaat-secret-token-value',
      AXIOM_DATASET: 'news-prod',
      AUTH_ACCESS_TOKEN_SECRET: 'test-auth-access-secret',
      AUTH_TOKEN_SECRET: 'test-auth-token-secret',
    };

    const sysHealth = new SystemHealthService(
      {
        checkReadiness: async () => ({
          status: 'ok',
          checks: { postgres: 'up', redis: 'up', meilisearch: 'up' },
        }),
      } as unknown as HealthService,
      {
        get: <T>(key: string) => configValues[key] as unknown as T,
      } as unknown as ConfigService,
      { client: null, bucketName: null } as unknown as R2Service,
      { client: null } as unknown as RazorpayService,
      { client: null } as unknown as ResendService,
      {
        getJobCounts: async () => ({
          waiting: 1,
          active: 0,
          completed: 9,
          failed: 0,
          delayed: 0,
        }),
        getWorkers: async () => [{ id: 'worker_1' }],
      } as never,
    );

    const report = await sysHealth.getFullSystemHealth();
    expect(report.services).toHaveLength(9);
    expect(report.queue.available).toBe(true);
    expect(report.queue.workerCount).toBe(1);

    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('supersecret');
    expect(serialized).not.toContain('redis_secret_token');
    expect(serialized).not.toContain('xaat-secret-token-value');
    expect(serialized).not.toContain('postgresql://');
  });

  it('PlatformSettingsService updates settings and records an audit event', async () => {
    const recorded: string[] = [];
    const tx = {
      query: async ({ text, values = [] }: { text: string; values?: unknown[] }) => {
        if (text.includes('SELECT * FROM "PlatformSetting"')) {
          return {
            rows: [
              {
                id: 'default',
                platformName: 'White Label News',
                platformLogoUrl: null,
                supportEmail: 'support@example.com',
                defaultTimezone: 'UTC',
                defaultLanguage: 'en',
                maintenanceMode: false,
                registrationPolicy: 'INVITE_ONLY',
                defaultPlanId: null,
                defaultTrialDays: 14,
                emailNotificationsEnabled: true,
              },
            ],
          };
        }
        if (text.startsWith('UPDATE "PlatformSetting"')) {
          return {
            rows: [
              {
                id: 'default',
                maintenanceMode: values[5],
                registrationPolicy: values[6],
                defaultPlanId: values[7],
              },
            ],
          };
        }
        if (text.startsWith('INSERT INTO "AuditLog"')) {
          recorded.push('PLATFORM_SETTINGS_UPDATED');
        }
        return { rows: [] };
      },
    };

    const databaseMock = {
      withPlatformAdminTransaction: async (
        _id: string,
        fn: (client: typeof tx) => Promise<unknown>,
      ) => fn(tx),
    } as unknown as DatabaseService;

    const settingsService = new PlatformSettingsService(databaseMock);

    const result = await settingsService.updateSettings('sa_1', {
      maintenanceMode: true,
      registrationPolicy: 'OPEN',
    });

    expect(result.maintenanceMode).toBe(true);
    expect(result.registrationPolicy).toBe('OPEN');
    expect(recorded).toEqual(['PLATFORM_SETTINGS_UPDATED']);
  });
});
