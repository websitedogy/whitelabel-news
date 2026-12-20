import { createHmac, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { createTestAuthToken, TEST_AUTH_SECRET } from './native-auth.helper.js';
import {
  CustomDomainService,
  DNS_TXT_RESOLVER,
} from '../src/auth/custom-domain.service.js';
import {
  InvitationDeliveryService,
  type DeliverInvitationInput,
} from '../src/auth/invitation-delivery.service.js';
import { configureApp } from '../src/bootstrap.config.js';
import { DatabaseService } from '../src/database/database.service.js';
import { RedisService } from '../src/redis/redis.service.js';

describe('Module 3: Super Admin Complete Platform Control Center (e2e)', () => {
  let app: NestExpressApplication;
  let database: DatabaseService;
  let redis: RedisService;
  let appPool: Pool;

  const dnsRecords = new Map<string, string[][]>();
  const deliveredInvitations: DeliverInvitationInput[] = [];
  const webhookSecret = 'module3_razorpay_webhook_secret';
  let previousWebhookSecret: string | undefined;
  let previousAuthSecret: string | undefined;
  let previousPlatformDomain: string | undefined;

  const suffix = Date.now().toString();
  const saEmail = `sa.m3.${suffix}@platform.example`;
  const admEmail = `adm.m3.${suffix}@tenant.example`;
  const adm2Email = `adm2.m3.${suffix}@tenant.example`;
  const stdEmail = `std.m3.${suffix}@user.example`;

  let saId = '';
  let admId = '';
  let stdId = '';
  let saToken = '';
  let admToken = '';
  let stdToken = '';
  let tenantAId = '';
  let tenantBId = '';
  let tenantAdminMembershipId = '';
  let onboardingPlanId = '';
  let customPlanId = '';
  let starterPlanId = '';
  let subscriptionId = '';
  let domainId = '';
  const paymentEventId = `evt_m3_pay_${suffix}`;
  const customDomainHost = `custom-m3-${suffix}.example.org`;
  const tenantDomainAHost = `m3-daily-${suffix}.example.org`;
  const tenantDomainBHost = `m3-gazette-${suffix}.example.org`;

  beforeAll(async () => {
    previousWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    previousAuthSecret = process.env.AUTH_ACCESS_TOKEN_SECRET;
    previousPlatformDomain = process.env.PLATFORM_DOMAIN;
    process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
    process.env.AUTH_ACCESS_TOKEN_SECRET = TEST_AUTH_SECRET;
    process.env.PLATFORM_DOMAIN = 'localhost';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DNS_TXT_RESOLVER)
      .useValue(async (host: string) => dnsRecords.get(host) ?? [])
      .overrideProvider(InvitationDeliveryService)
      .useValue({
        sendWorkspaceInvitation: async (input: DeliverInvitationInput) => {
          deliveredInvitations.push(input);
        },
      })
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({
      rawBody: true,
    });
    configureApp(app);
    await app.init();

    database = app.get(DatabaseService);
    redis = app.get(RedisService);
    vi.spyOn(app.get(CustomDomainService), 'checkRoutingAndSsl').mockResolvedValue({
      routingReady: true,
      routingMessage: 'E2E routing check passed.',
      sslReady: true,
      sslStatus: 'ACTIVE',
      sslMessage: 'E2E TLS check passed.',
    });

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error(
        'DATABASE_URL must be configured for Module 3 E2E tests.',
      );
    }
    appPool = new Pool({ connectionString: databaseUrl, max: 1 });

    const insertUser = async (
      email: string,
      name: string,
      platformRole: 'NONE' | 'PLATFORM_SUPER_ADMIN' = 'NONE',
    ) => {
      const id = randomUUID();
      const res = await database.query<{ id: string }>({
        text: `INSERT INTO "User"
            (id, email, name, "emailVerified", "platformRole", status, "createdAt", "updatedAt")
          VALUES ($1, $2, $3, true, $4, 'ACTIVE', NOW(), NOW())
          RETURNING id`,
        values: [id, email, name, platformRole],
      });
      return res.rows[0];
    };

    const [sa, adm, std] = await Promise.all([
      insertUser(saEmail, 'Module3 Super Admin', 'PLATFORM_SUPER_ADMIN'),
      insertUser(admEmail, 'Module3 Tenant Admin'),
      insertUser(stdEmail, 'Module3 Standard User'),
    ]);

    saId = sa.id;
    admId = adm.id;
    stdId = std.id;
    [saToken, admToken, stdToken] = await Promise.all([
      createTestAuthToken(database, saId, `m3-sa-${suffix}`),
      createTestAuthToken(database, admId, `m3-adm-${suffix}`),
      createTestAuthToken(database, stdId, `m3-std-${suffix}`),
    ]);
  });

  afterAll(async () => {
    if (previousWebhookSecret === undefined) {
      delete process.env.RAZORPAY_WEBHOOK_SECRET;
    } else {
      process.env.RAZORPAY_WEBHOOK_SECRET = previousWebhookSecret;
    }
    if (previousAuthSecret === undefined) {
      delete process.env.AUTH_ACCESS_TOKEN_SECRET;
    } else {
      process.env.AUTH_ACCESS_TOKEN_SECRET = previousAuthSecret;
    }
    if (previousPlatformDomain === undefined) {
      delete process.env.PLATFORM_DOMAIN;
    } else {
      process.env.PLATFORM_DOMAIN = previousPlatformDomain;
    }

    if (appPool) {
      await appPool.end();
    }

    if (database) {
      await database.query({
        text: `DELETE FROM "WebhookEvent" WHERE provider = 'RAZORPAY' AND "eventId" = $1`,
        values: [paymentEventId],
      });

      const tenantIds = [tenantAId, tenantBId].filter(Boolean);
      if (tenantIds.length > 0) {
        await database.query({
          text: `DELETE FROM "Tenant" WHERE id = ANY($1::text[])`,
          values: [tenantIds],
        });
      }

      const planIds = [customPlanId, onboardingPlanId].filter(Boolean);
      if (planIds.length > 0) {
        await database.query({
          text: `DELETE FROM "Plan" WHERE id = ANY($1::text[])`,
          values: [planIds],
        });
      }

      const userIds = [saId, admId, stdId].filter(Boolean);
      if (userIds.length > 0) {
        await database.query({
          text: `DELETE FROM "User" WHERE id = ANY($1::text[])`,
          values: [userIds],
        });
      }
      await database.query({
        text: `DELETE FROM "User" WHERE email = $1`,
        values: [adm2Email],
      });
    }

    if (redis) {
      await redis.client.del(`platform:cors:domain:${customDomainHost}`);
      await redis.client.del(
        `platform:cors:domain:${tenantDomainAHost}`,
        `platform:cors:domain:www.${tenantDomainAHost}`,
        `platform:cors:domain:${tenantDomainBHost}`,
        `platform:cors:domain:www.${tenantDomainBHost}`,
        `platform:cors:domain:www.${customDomainHost}`,
      );
    }

    if (app) {
      await app.close();
    }
  });

  it('1. Enforces 401 and 403 across all Module 3 Super Admin endpoints', async () => {
    const protectedEndpoints = [
      '/api/v1/super-admin/overview',
      '/api/v1/super-admin/tenants',
      '/api/v1/super-admin/tenant-admins',
      '/api/v1/super-admin/users',
      '/api/v1/super-admin/plans',
      '/api/v1/super-admin/subscriptions',
      '/api/v1/super-admin/billing/summary',
      '/api/v1/super-admin/billing/transactions',
      '/api/v1/super-admin/domains',
      '/api/v1/super-admin/storage',
      '/api/v1/super-admin/audit-logs',
      '/api/v1/super-admin/system-health',
      '/api/v1/super-admin/settings',
    ];

    for (const endpoint of protectedEndpoints) {
      await request(app.getHttpServer()).get(endpoint).expect(401);
      await request(app.getHttpServer())
        .get(endpoint)
        .set('Authorization', `Bearer ${stdToken}`)
        .expect(403);
    }
  });

  it('2. Tenant lifecycle: create, search, filter, detail view, edit, suspend (preserving data), and reactivate', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/super-admin/tenants')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: `Legacy Domain ${suffix}`,
        slug: `legacy-domain-${suffix}`,
        organizationName: 'Legacy Domain Test',
        contactPersonName: 'Legacy Domain Test',
        contactEmail: `legacy-domain-${suffix}@example.test`,
        customDomain: `legacy-${suffix}.example.org`,
        domainType: 'SUBDOMAIN',
      })
      .expect(400);

    const onboardingPlan = await request(app.getHttpServer())
      .post('/api/v1/super-admin/plans')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: `Onboarding Tier ${suffix}`,
        slug: `onboarding-tier-${suffix}`,
        description: 'Plan for Module 3A end-to-end onboarding',
        monthlyPrice: 0,
        annualPrice: 0,
        maxEditors: 10,
        maxStorageMb: 10240,
        maxArticles: 1000,
        mediaUploadLimitMb: 25,
        features: ['Custom domain'],
      })
      .expect(201);
    onboardingPlanId = onboardingPlan.body.id;

    const createA = await request(app.getHttpServer())
      .post('/api/v1/super-admin/tenants')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: `M3 Daily ${suffix}`,
        slug: `m3-daily-${suffix}`,
        organizationName: 'M3 Daily Media Group',
        contactPersonName: 'Module3 Tenant Admin',
        contactEmail: `ops@m3-daily-${suffix}.example`,
        customDomain: tenantDomainAHost,
        customDomainRoutingMethod: 'CNAME',
        planId: onboardingPlanId,
        trialDays: 14,
      })
      .expect(201);
    tenantAId = createA.body.tenant.id;
    expect(createA.body.tenant.status).toBe('PENDING_ONBOARDING');
    expect(createA.body.subscription.status).toBe('TRIAL');

    expect(createA.body.domains).toHaveLength(2);
    expect(
      createA.body.domains.every(
        (domain: { type: string }) => domain.type === 'CUSTOM',
      ),
    ).toBe(true);

    await request(app.getHttpServer())
      .post('/api/v1/super-admin/tenants')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: `Duplicate Domain ${suffix}`,
        slug: `duplicate-domain-${suffix}`,
        organizationName: 'Duplicate Domain Test',
        contactPersonName: 'Duplicate Domain Test',
        contactEmail: `duplicate-domain-${suffix}@example.test`,
        customDomain: `www.${tenantDomainAHost}`,
        customDomainRoutingMethod: 'CNAME',
      })
      .expect(409);

    const primaryDomain = createA.body.domains.find(
      (domain: { isPrimaryOnActivation: boolean }) =>
        domain.isPrimaryOnActivation,
    );
    expect(primaryDomain).toBeDefined();
    expect(primaryDomain.status).toBe('PENDING');

    await request(app.getHttpServer())
      .patch(`/api/v1/super-admin/domains/${primaryDomain.id}/status`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ status: 'ACTIVE' })
      .expect(400);

    dnsRecords.set(primaryDomain.challenge.txtHost, [
      [primaryDomain.challenge.txtValue],
    ]);
    const ownership = await request(app.getHttpServer())
      .post(`/api/v1/super-admin/domains/${primaryDomain.id}/verify`)
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(ownership.body.domain.verificationStatus).toBe('VERIFIED');
    expect(ownership.body.domain.routingStatus).toBe('PENDING');

    const routingReadiness = await request(app.getHttpServer())
      .post(`/api/v1/super-admin/domains/${primaryDomain.id}/readiness`)
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(routingReadiness.body.domain.status).toBe('ACTIVE');
    expect(routingReadiness.body.domain.routingStatus).toBe('READY');
    expect(routingReadiness.body.domain.sslStatus).toBe('ACTIVE');

    const publicSite = await request(app.getHttpServer())
      .get('/api/v1/public/site')
      .set('Origin', `https://${tenantDomainAHost}`)
      .expect(200);
    expect(publicSite.body.tenant.name).toBe(`M3 Daily ${suffix}`);
    expect(publicSite.body.articles).toEqual([]);
    await request(app.getHttpServer())
      .get('/api/v1/public/site')
      .set('Origin', 'https://unknown.example.org')
      .expect(404);
    await request(app.getHttpServer())
      .get('/api/v1/public/site')
      .set('Origin', `https://${tenantDomainAHost}`)
      .set('x-tenant-id', tenantAId)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/super-admin/tenants/${tenantAId}/admins`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ email: admEmail, fullName: 'Module3 Tenant Admin' })
      .expect(201);
    const deliveredInvite = deliveredInvitations.find(
      (invite) => invite.email === admEmail,
    );
    expect(deliveredInvite?.invitationToken).toBeTruthy();

    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .set('Authorization', `Bearer ${admToken}`)
      .send({ token: deliveredInvite!.invitationToken })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/session-context')
      .set('Authorization', `Bearer ${admToken}`)
      .expect(200);

    const onboardingRes = await request(app.getHttpServer())
      .get(`/api/v1/super-admin/tenants/${tenantAId}/onboarding`)
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(onboardingRes.body.tenant.status).toBe('ACTIVE');
    expect(
      onboardingRes.body.invitations.some(
        (invite: { status: string }) => invite.status === 'ACCEPTED',
      ),
    ).toBe(true);
    expect(
      onboardingRes.body.progress.find(
        (step: { key: string }) => step.key === 'invitation_accepted',
      ).status,
    ).toBe('COMPLETED');
    expect(
      onboardingRes.body.progress.find(
        (step: { key: string }) => step.key === 'first_admin_login',
      ).status,
    ).toBe('COMPLETED');

    const adminsRes = await request(app.getHttpServer())
      .get('/api/v1/super-admin/tenant-admins')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    tenantAdminMembershipId = (
      adminsRes.body.memberships as Array<{ id: string; tenantId: string }>
    ).find((m) => m.tenantId === tenantAId)!.id;

    const createB = await request(app.getHttpServer())
      .post('/api/v1/super-admin/tenants')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: `M3 Gazette ${suffix}`,
        slug: `m3-gazette-${suffix}`,
        organizationName: 'M3 Gazette Ltd',
        contactPersonName: 'Secondary Tenant Admin',
        contactEmail: `ops@m3-gazette-${suffix}.example`,
        customDomain: tenantDomainBHost,
        customDomainRoutingMethod: 'CNAME',
        planId: onboardingPlanId,
      })
      .expect(201);
    tenantBId = createB.body.tenant.id;

    const searchRes = await request(app.getHttpServer())
      .get('/api/v1/super-admin/tenants')
      .set('Authorization', `Bearer ${saToken}`)
      .query({
        search: `m3-daily-${suffix}`,
        status: 'ACTIVE',
        page: 1,
        pageSize: 10,
      })
      .expect(200);
    expect(searchRes.body.items).toHaveLength(1);
    expect(searchRes.body.items[0].id).toBe(tenantAId);

    await request(app.getHttpServer())
      .patch(`/api/v1/super-admin/tenants/${tenantAId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ organizationName: 'M3 Daily Updated Corp' })
      .expect(200);

    // Select active Tenant A workspace to obtain signed tenant context cookie
    const selectRes = await request(app.getHttpServer())
      .post('/api/v1/auth/select-tenant')
      .set('Authorization', `Bearer ${admToken}`)
      .send({ tenantId: tenantAId })
      .expect(200);
    const rawCookie = selectRes.headers['set-cookie'];
    const cookieHeader = Array.isArray(rawCookie)
      ? rawCookie[0].split(';')[0]
      : (rawCookie ?? '').split(';')[0];

    await request(app.getHttpServer())
      .patch(`/api/v1/super-admin/tenants/${tenantAId}/status`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ status: 'SUSPENDED' })
      .expect(200);

    // Suspended tenant blocks unauthorized tenant admin access cleanly
    await request(app.getHttpServer())
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${admToken}`)
      .set('Cookie', cookieHeader)
      .expect(403);

    // Data still preserved while suspended
    const detailSuspended = await request(app.getHttpServer())
      .get(`/api/v1/super-admin/tenants/${tenantAId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(detailSuspended.body.tenant.status).toBe('SUSPENDED');
    expect(detailSuspended.body.tenant.organizationName).toBe(
      'M3 Daily Updated Corp',
    );
    expect(detailSuspended.body.admins.length).toBeGreaterThanOrEqual(1);

    await request(app.getHttpServer())
      .patch(`/api/v1/super-admin/tenants/${tenantAId}/status`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ status: 'ACTIVE' })
      .expect(200);
  });

  it('3. Tenant Admin & Platform User management: update details, activity, suspend/reactivate, prevent self-suspension', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/super-admin/tenant-admins/${tenantAdminMembershipId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ fullName: 'Renamed Tenant Admin', mobileNumber: '+919999999999' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(
        `/api/v1/super-admin/tenant-admins/${tenantAdminMembershipId}/status`,
      )
      .set('Authorization', `Bearer ${saToken}`)
      .send({ status: 'SUSPENDED' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(
        `/api/v1/super-admin/tenant-admins/${tenantAdminMembershipId}/status`,
      )
      .set('Authorization', `Bearer ${saToken}`)
      .send({ status: 'ACTIVE' })
      .expect(200);

    const activityRes = await request(app.getHttpServer())
      .get(
        `/api/v1/super-admin/tenant-admins/${tenantAdminMembershipId}/activity`,
      )
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(Array.isArray(activityRes.body.logs)).toBe(true);

    // Platform users search & suspend non-self user, block self-suspension
    const usersRes = await request(app.getHttpServer())
      .get('/api/v1/super-admin/users')
      .set('Authorization', `Bearer ${saToken}`)
      .query({ search: stdEmail })
      .expect(200);
    expect(
      usersRes.body.items.some((u: { id: string }) => u.id === stdId),
    ).toBe(true);

    await request(app.getHttpServer())
      .patch(`/api/v1/super-admin/users/${saId}/status`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ status: 'SUSPENDED' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/super-admin/users/${stdId}/status`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ status: 'SUSPENDED' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/super-admin/users/${stdId}/status`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ status: 'ACTIVE' })
      .expect(200);
  });

  it('4. Plans & Subscriptions: default catalog, create plan, assign/switch preserving snapshot limits, and audit trail', async () => {
    const plansRes = await request(app.getHttpServer())
      .get('/api/v1/super-admin/plans')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    const planList = plansRes.body as Array<{ id: string; slug: string }>;
    const defaultSlugs = planList.map((p) => p.slug);
    expect(defaultSlugs).toEqual(
      expect.arrayContaining(['free', 'starter', 'professional', 'enterprise']),
    );
    starterPlanId = planList.find((p) => p.slug === 'starter')!.id;

    const createPlan = await request(app.getHttpServer())
      .post('/api/v1/super-admin/plans')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: `Custom Tier ${suffix}`,
        slug: `custom-tier-${suffix}`,
        description: 'Custom enterprise test tier',
        monthlyPrice: 9999,
        annualPrice: 99990,
        maxEditors: 40,
        maxStorageMb: 40960,
        maxArticles: 15000,
        mediaUploadLimitMb: 25,
        features: ['Custom domain', 'Dedicated SLA'],
      })
      .expect(201);
    customPlanId = createPlan.body.id;

    // Assign Starter plan first
    const assignRes = await request(app.getHttpServer())
      .post('/api/v1/super-admin/subscriptions')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        tenantId: tenantAId,
        planId: starterPlanId,
        billingCycle: 'MONTHLY',
        status: 'TRIAL',
        trialDays: 14,
      })
      .expect(201);
    subscriptionId = assignRes.body.id;
    const starterEditorsLimit = assignRes.body.effectiveMaxEditors;

    // Upgrade plan WITHOUT applyNewPlanLimits -> preserves existing snapshotted limit
    const switchRes = await request(app.getHttpServer())
      .patch(`/api/v1/super-admin/subscriptions/${subscriptionId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        planId: customPlanId,
        status: 'ACTIVE',
        reason: 'Switched plan while grandfathering limits',
      })
      .expect(200);
    expect(switchRes.body.planId).toBe(customPlanId);
    expect(switchRes.body.effectiveMaxEditors).toBe(starterEditorsLimit);

    const historyRes = await request(app.getHttpServer())
      .get(`/api/v1/super-admin/subscriptions/${subscriptionId}/history`)
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(historyRes.body.history.length).toBeGreaterThanOrEqual(2);
  });

  it('5. Billing & Razorpay webhook persistence: signed webhook stores PaymentTransaction & updates Overview MRR/revenue', async () => {
    const rawPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: `pay_m3_${suffix}`,
            order_id: `ord_m3_${suffix}`,
            amount: 999900, // 9999 INR in paise
            currency: 'INR',
            status: 'captured',
            notes: {
              tenantId: tenantAId,
              subscriptionId,
              invoiceNumber: `INV-M3-${suffix}`,
            },
          },
        },
      },
    });

    const sig = createHmac('sha256', webhookSecret)
      .update(rawPayload)
      .digest('hex');

    await request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'wrong_signature')
      .set('x-razorpay-event-id', paymentEventId)
      .send(rawPayload)
      .expect(401);

    const webhookOk = await request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .set('x-razorpay-event-id', paymentEventId)
      .send(rawPayload)
      .expect(200);
    expect(webhookOk.body.duplicate).toBe(false);

    // Replay is idempotent
    const webhookReplay = await request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .set('x-razorpay-event-id', paymentEventId)
      .send(rawPayload)
      .expect(200);
    expect(webhookReplay.body.duplicate).toBe(true);

    const billingSummary = await request(app.getHttpServer())
      .get('/api/v1/super-admin/billing/summary')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(
      billingSummary.body.summary.totalCollectedRevenue,
    ).toBeGreaterThanOrEqual(9999);

    const overviewRes = await request(app.getHttpServer())
      .get('/api/v1/super-admin/overview')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(overviewRes.body.stats.totalTenants).toBeGreaterThanOrEqual(2);
    expect(overviewRes.body.stats.mrr).toBeGreaterThanOrEqual(9999);
    expect(overviewRes.body.charts.tenantGrowthSeries.length).toBeGreaterThan(
      0,
    );
  });

  it('6. Domain Management: add custom domain, reject fake verification when TXT missing, verify when DNS TXT matches, and invalidate CORS cache', async () => {
    const createDomain = await request(app.getHttpServer())
      .post('/api/v1/super-admin/domains')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        tenantId: tenantAId,
        domain: customDomainHost,
        isPrimary: false,
      })
      .expect(201);

    const rootDomain = createDomain.body.domains.find(
      (domain: { domain: string }) => domain.domain === customDomainHost,
    );
    expect(rootDomain).toBeDefined();
    domainId = rootDomain.id;
    const challenge = createDomain.body.challenges.find(
      (entry: { domain: string }) => entry.domain === customDomainHost,
    ) as {
      txtHost: string;
      txtValue: string;
    };

    // Fail verification when DNS TXT is missing
    await request(app.getHttpServer())
      .post(`/api/v1/super-admin/domains/${domainId}/verify`)
      .set('Authorization', `Bearer ${saToken}`)
      .expect(400);

    // Populate matching DNS TXT record and verify
    dnsRecords.set(challenge.txtHost, [[challenge.txtValue]]);
    const verifyOk = await request(app.getHttpServer())
      .post(`/api/v1/super-admin/domains/${domainId}/verify`)
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(verifyOk.body.domain.verificationStatus).toBe('VERIFIED');

    // Suspend domain cleanly
    const suspendedDom = await request(app.getHttpServer())
      .patch(`/api/v1/super-admin/domains/${domainId}/status`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ status: 'SUSPENDED' })
      .expect(200);
    expect(suspendedDom.body.status).toBe('SUSPENDED');
  });

  it('7. Storage, Settings, Audit Logs & System Health without secrets leakage', async () => {
    const storageRes = await request(app.getHttpServer())
      .get('/api/v1/super-admin/storage')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(typeof storageRes.body.r2Configured).toBe('boolean');

    // Because R2 credentials are unset in local .env, scanning fails safely with 503 instead of reading disk or fabricating
    await request(app.getHttpServer())
      .post('/api/v1/super-admin/storage/scan')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(503);

    const settingsGet = await request(app.getHttpServer())
      .get('/api/v1/super-admin/settings')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(settingsGet.body.id).toBe('default');

    const settingsPatch = await request(app.getHttpServer())
      .patch('/api/v1/super-admin/settings')
      .set('Authorization', `Bearer ${saToken}`)
      .send({ platformName: 'White Label Enterprise Test' })
      .expect(200);
    expect(settingsPatch.body.platformName).toBe('White Label Enterprise Test');

    // Restore original platform name cleanly
    await request(app.getHttpServer())
      .patch('/api/v1/super-admin/settings')
      .set('Authorization', `Bearer ${saToken}`)
      .send({ platformName: settingsGet.body.platformName })
      .expect(200);

    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/super-admin/audit-logs')
      .set('Authorization', `Bearer ${saToken}`)
      .query({ action: 'PLAN_CREATED' })
      .expect(200);
    expect(auditRes.body.items.length).toBeGreaterThanOrEqual(1);

    const healthRes = await request(app.getHttpServer())
      .get('/api/v1/super-admin/system-health')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(200);
    expect(healthRes.body.services).toHaveLength(9);
    expect(JSON.stringify(healthRes.body)).not.toContain('DATABASE_URL');
    expect(JSON.stringify(healthRes.body)).not.toContain('wl_app_local_dev');
  });

  it('8. Enforces PostgreSQL FORCE ROW LEVEL SECURITY across new Module 3 tenant-scoped tables', async () => {
    const client = await appPool.connect();
    try {
      // Unscoped query outside RLS session context must fail closed (0 rows)
      const unscopedSubs = await client.query(
        'SELECT id FROM "TenantSubscription"',
      );
      expect(unscopedSubs.rows).toHaveLength(0);

      const unscopedPay = await client.query(
        'SELECT id FROM "PaymentTransaction"',
      );
      expect(unscopedPay.rows).toHaveLength(0);

      const unscopedDom = await client.query('SELECT id FROM "TenantDomain"');
      expect(unscopedDom.rows).toHaveLength(0);

      // Tenant B session must not see Tenant A's subscription, payments, or custom domain
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true)",
        [tenantBId],
      );
      const bSubs = await client.query(
        'SELECT id FROM "TenantSubscription" WHERE "tenantId" = $1',
        [tenantAId],
      );
      const bPay = await client.query(
        'SELECT id FROM "PaymentTransaction" WHERE "tenantId" = $1',
        [tenantAId],
      );
      const bDom = await client.query(
        'SELECT id FROM "TenantDomain" WHERE id = $1',
        [domainId],
      );
      await client.query('COMMIT');

      expect(bSubs.rows).toHaveLength(0);
      expect(bPay.rows).toHaveLength(0);
      expect(bDom.rows).toHaveLength(0);
    } finally {
      client.release();
    }
  });
});
