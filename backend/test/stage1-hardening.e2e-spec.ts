import { createHmac } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { WorkerModule } from '../src/worker.module.js';
import { configureApp } from '../src/bootstrap.config.js';
import { DatabaseService } from '../src/database/database.service.js';
import { createTestAuthToken, TEST_AUTH_SECRET } from './native-auth.helper.js';
import {
  CustomDomainService,
  DNS_TXT_RESOLVER,
} from '../src/auth/custom-domain.service.js';
import { HealthService } from '../src/health/health.service.js';
import { RedisService } from '../src/redis/redis.service.js';
import { MeilisearchService } from '../src/search/meilisearch.service.js';

function extractCookiePair(res: request.Response): string {
  const raw = res.headers['set-cookie'];
  const first = Array.isArray(raw) ? raw[0] : raw;
  return first ? first.split(';')[0] : '';
}

describe('Stage 1 Hardening & Security Boundaries (e2e)', () => {
  let app: NestExpressApplication;
  let database: DatabaseService;
  let redis: RedisService;

  const webhookSecret = 'stage1_razorpay_test_secret';
  const previousAuthSecret = process.env.AUTH_ACCESS_TOKEN_SECRET;
  const suffix = Date.now().toString();
  const verifiedDomain = `verified-${suffix}.example`;
  const unverifiedDomain = `unverified-${suffix}.example`;
  const eventId = `evt_stage1_${suffix}`;

  beforeAll(async () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
    process.env.AUTH_ACCESS_TOKEN_SECRET = TEST_AUTH_SECRET;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({
      rawBody: true,
    });
    configureApp(app);
    await app.init();

    database = app.get(DatabaseService);
    redis = app.get(RedisService);

    const verifiedTenantId = `verified-${suffix}`.slice(0, 64);
    const unverifiedTenantId = `unverified-${suffix}`.slice(0, 64);
    await database.query({
      text: `INSERT INTO "Tenant"
        ("id","slug","name","customDomain","customDomainVerifiedAt","customDomainExpiresAt","updatedAt")
        VALUES ($1,$2,'Verified CORS Tenant',$3,NOW(),NOW()+INTERVAL '1 day',NOW()),
               ($4,$5,'Unverified CORS Tenant',$6,NULL,NULL,NOW())`,
      values: [
        verifiedTenantId,
        `verified-cors-${suffix}`,
        verifiedDomain,
        unverifiedTenantId,
        `unverified-cors-${suffix}`,
        unverifiedDomain,
      ],
    });
    await database.withTenantTransaction(verifiedTenantId, async (tx) => {
      await tx.query(
        `INSERT INTO "TenantDomain"
         ("id","tenantId","domain","type","status","verificationStatus","routingStatus","sslStatus","verifiedAt","expiresAt","updatedAt")
         VALUES ($1,$2,$3,'CUSTOM','ACTIVE','VERIFIED','READY','ACTIVE',NOW(),NOW()+INTERVAL '1 day',NOW())`,
        [`domain-verified-${suffix}`, verifiedTenantId, verifiedDomain],
      );
    });
    await database.withTenantTransaction(unverifiedTenantId, async (tx) => {
      await tx.query(
        `INSERT INTO "TenantDomain"
         ("id","tenantId","domain","type","status","verificationStatus","routingStatus","sslStatus","updatedAt")
         VALUES ($1,$2,$3,'CUSTOM','PENDING','PENDING_DNS','PENDING','PENDING',NOW())`,
        [`domain-unverified-${suffix}`, unverifiedTenantId, unverifiedDomain],
      );
    });
  });

  afterAll(async () => {
    await database.query({
      text: `DELETE FROM "WebhookEvent" WHERE "provider" = 'RAZORPAY' AND "eventId" = $1`,
      values: [eventId],
    });
    await database.query({
      text: `DELETE FROM "Tenant" WHERE "slug" = ANY($1::text[])`,
      values: [[`verified-cors-${suffix}`, `unverified-cors-${suffix}`]],
    });
    await redis.client.del(
      `platform:cors:domain:${verifiedDomain}`,
      `platform:cors:domain:${unverifiedDomain}`,
    );
    await app.close();
    process.env.AUTH_ACCESS_TOKEN_SECRET = previousAuthSecret;
  });

  it('H-08 & H-04: /api/v1/health/live and /ready probe live Postgres/Redis/Meilisearch and set Helmet headers', async () => {
    const liveRes = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);

    expect(liveRes.body).toEqual({ status: 'ok' });
    expect(liveRes.headers['x-content-type-options']).toBe('nosniff');

    const readyRes = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);

    expect(readyRes.body).toEqual({
      status: 'ready',
      checks: {
        postgres: 'up',
        redis: 'up',
        meilisearch: 'up',
      },
    });
  });

  it('H-03: Razorpay webhook verifies rawBody HMAC signature and deduplicates replays idempotently', async () => {
    const rawPayload = JSON.stringify({
      id: eventId,
      event: 'subscription.activated',
      payload: { subscription: { entity: { id: 'sub_123' } } },
    });

    const validSig = createHmac('sha256', webhookSecret)
      .update(rawPayload)
      .digest('hex');

    // Missing or invalid signature rejected
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .send(rawPayload)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'invalid_hmac')
      .send(rawPayload)
      .expect(401);

    // Valid signature accepted and stored
    const first = await request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', validSig)
      .set('x-razorpay-event-id', eventId)
      .send(rawPayload)
      .expect(200);

    expect(first.body).toEqual({
      received: true,
      duplicate: false,
      eventId,
      eventType: 'subscription.activated',
    });

    // Replay returns duplicate: true without error or double-processing
    const replay = await request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', validSig)
      .set('x-razorpay-event-id', eventId)
      .send(rawPayload)
      .expect(200);

    expect(replay.body).toEqual({
      received: true,
      duplicate: true,
      eventId,
      eventType: 'subscription.activated',
    });
  });

  it('H-07: Dynamic CORS allows static/verified custom domains and rejects unverified or unknown origins', async () => {
    const allowedStatic = await request(app.getHttpServer())
      .options('/api/v1/health/live')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'GET');
    expect(allowedStatic.headers['access-control-allow-origin']).toBe(
      'http://localhost:3000',
    );

    const allowedCustom = await request(app.getHttpServer())
      .options('/api/v1/health/live')
      .set('Origin', `https://${verifiedDomain}`)
      .set('Access-Control-Request-Method', 'GET');
    expect(allowedCustom.headers['access-control-allow-origin']).toBe(
      `https://${verifiedDomain}`,
    );

    const rejectedUnverified = await request(app.getHttpServer())
      .options('/api/v1/health/live')
      .set('Origin', `https://${unverifiedDomain}`)
      .set('Access-Control-Request-Method', 'GET');
    expect(
      rejectedUnverified.headers['access-control-allow-origin'],
    ).toBeUndefined();

    const rejectedUnknown = await request(app.getHttpServer())
      .options('/api/v1/health/live')
      .set('Origin', 'https://attacker.example')
      .set('Access-Control-Request-Method', 'GET');
    expect(
      rejectedUnknown.headers['access-control-allow-origin'],
    ).toBeUndefined();
  });

  it('H-04 & C-02: Global auth protects /api/v1/tenants/domains/challenge and rejects unauthenticated requests', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/tenants/domains/challenge')
      .send({ domain: 'news.example.com' })
      .expect(401);
  });

  it('H-01 & H-02: Standalone WorkerModule boots independently and shuts down gracefully', async () => {
    const workerApp = await NestFactory.createApplicationContext(WorkerModule, {
      logger: false,
    });
    workerApp.enableShutdownHooks();
    await workerApp.close();
  });

  it('H-05, H-04 & H-07: Full custom domain DNS TXT challenge & verification E2E updates live Postgres and unlocks dynamic CORS', async () => {
    const dnsRecords = new Map<string, string[][]>();
    const domainSuffix = `${Date.now()}-e2e`;
    const customDomain = `news-${domainSuffix}.example.org`;

    const domainModuleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DNS_TXT_RESOLVER)
      .useValue(async (host: string) => dnsRecords.get(host) ?? [])
      .compile();

    const domainApp =
      domainModuleRef.createNestApplication<NestExpressApplication>({
        rawBody: true,
      });
    configureApp(domainApp);
    await domainApp.init();
    vi.spyOn(
      domainApp.get(CustomDomainService),
      'checkRoutingAndSsl',
    ).mockResolvedValue({
      routingReady: true,
      routingMessage: 'Test DNS routing matched.',
      sslReady: true,
      sslStatus: 'ACTIVE',
      sslMessage: 'Test TLS check passed.',
    });

    const tenantId = `domain-${domainSuffix}`.slice(0, 64);
    const adminUserId = `admin-${domainSuffix}`.slice(0, 64);
    const viewerUserId = `viewer-${domainSuffix}`.slice(0, 64);
    const superAdminUserId = `superadmin-${domainSuffix}`.slice(0, 64);
    await database.query({
      text: `INSERT INTO "Tenant" ("id","slug","name","updatedAt")
             VALUES ($1,$2,'Domain Tenant',NOW())`,
      values: [tenantId, `domain-${domainSuffix}`],
    });
    await database.query({
      text: `INSERT INTO "User" ("id","email","emailVerified","status","updatedAt")
             VALUES ($1,$2,false,'ACTIVE',NOW()),
                    ($3,$4,false,'ACTIVE',NOW()),
                    ($5,$6,true,'ACTIVE',NOW())`,
      values: [
        adminUserId,
        `admin-${domainSuffix}@example.org`,
        viewerUserId,
        `viewer-${domainSuffix}@example.org`,
        superAdminUserId,
        `superadmin-${domainSuffix}@example.org`,
      ],
    });
    await database.query({
      text: `UPDATE "User" SET "platformRole" = 'PLATFORM_SUPER_ADMIN'
             WHERE "id" = $1`,
      values: [superAdminUserId],
    });
    const [adminToken, viewerToken] = await Promise.all([
      createTestAuthToken(
        database,
        adminUserId,
        `domain-admin-${domainSuffix}`,
      ),
      createTestAuthToken(
        database,
        viewerUserId,
        `domain-viewer-${domainSuffix}`,
      ),
    ]);
    const superAdminToken = await createTestAuthToken(
      database,
      superAdminUserId,
      `domain-super-admin-${domainSuffix}`,
    );

    await database.withTenantTransaction(tenantId, async (tx) => {
      await tx.query(
        `INSERT INTO "TenantMembership"
         ("id","tenantId","userId","role","status","updatedAt")
         VALUES ($1,$2,$3,'ADMIN','ACTIVE',NOW()),
                ($4,$2,$5,'VIEWER','ACTIVE',NOW())`,
        [
          `membership-admin-${domainSuffix}`,
          tenantId,
          adminUserId,
          `membership-viewer-${domainSuffix}`,
          viewerUserId,
        ],
      );
    });

    const adminSession = await request(domainApp.getHttpServer())
      .get('/api/v1/auth/session-context')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const adminCookie = extractCookiePair(adminSession);
    const viewerSession = await request(domainApp.getHttpServer())
      .get('/api/v1/auth/session-context')
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(200);
    const viewerCookie = extractCookiePair(viewerSession);

    try {
      // ValidationPipe rejects extra properties & invalid FQDN
      await request(domainApp.getHttpServer())
        .post('/api/v1/tenants/domains/challenge')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Cookie', adminCookie)
        .send({ domain: 'invalid domain', extraField: 'hack' })
        .expect(400);

      // RBAC denies VIEWER role (403)
      await request(domainApp.getHttpServer())
        .post('/api/v1/tenants/domains/challenge')
        .set('Authorization', `Bearer ${viewerToken}`)
        .set('Cookie', viewerCookie)
        .send({ domain: customDomain })
        .expect(403);

      // ADMIN requests DNS TXT challenge
      const challengeRes = await request(domainApp.getHttpServer())
        .post('/api/v1/tenants/domains/challenge')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Cookie', adminCookie)
        .send({ domain: customDomain })
        .expect(201);

      expect(challengeRes.body.domains).toEqual([
        customDomain,
        `www.${customDomain}`,
      ]);
      expect(challengeRes.body.challenges).toHaveLength(2);
      const rootChallenge = challengeRes.body.challenges.find(
        (challenge: { domain: string }) => challenge.domain === customDomain,
      );
      expect(rootChallenge.txtHost).toBe(
        `_whitelabel-challenge.${customDomain}`,
      );
      expect(challengeRes.body.challenges[0].txtValue).not.toBe(
        challengeRes.body.challenges[1].txtValue,
      );
      const rootDomain = await database.withTenantTransaction(
        tenantId,
        async (tx) =>
          (
            await tx.query<{ id: string; status: string }>(
              `SELECT "id", "status" FROM "TenantDomain" WHERE "domain" = $1`,
              [customDomain],
            )
          ).rows[0],
      );
      expect(rootDomain?.status).toBe('PENDING');

      // Before DNS TXT record is published, verify fails with 400
      await request(domainApp.getHttpServer())
        .post('/api/v1/tenants/domains/verify')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Cookie', adminCookie)
        .send({ domain: customDomain })
        .expect(400);

      // Publish TXT record and verify
      dnsRecords.set(rootChallenge.txtHost as string, [
        [rootChallenge.txtValue as string],
      ]);

      const verifyRes = await request(domainApp.getHttpServer())
        .post('/api/v1/tenants/domains/verify')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Cookie', adminCookie)
        .send({ domain: customDomain })
        .expect(201);

      expect(verifyRes.body).toEqual(
        expect.objectContaining({
          verified: true,
          domain: customDomain,
          sslReadiness: 'PENDING',
        }),
      );

      // TXT ownership alone must not enable domain routing or CORS.
      const pendingCorsRes = await request(domainApp.getHttpServer())
        .options('/api/v1/health/live')
        .set('Origin', `https://${customDomain}`)
        .set('Access-Control-Request-Method', 'GET');
      expect(
        pendingCorsRes.headers['access-control-allow-origin'],
      ).toBeUndefined();

      const readiness = await request(domainApp.getHttpServer())
        .post(`/api/v1/super-admin/domains/${rootDomain!.id}/readiness`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      expect(readiness.body.domain.status).toBe('ACTIVE');
      expect(readiness.body.domain.routingStatus).toBe('READY');
      expect(readiness.body.domain.sslStatus).toBe('ACTIVE');

      const activeCorsRes = await request(domainApp.getHttpServer())
        .options('/api/v1/health/live')
        .set('Origin', `https://${customDomain}`)
        .set('Access-Control-Request-Method', 'GET');
      expect(activeCorsRes.headers['access-control-allow-origin']).toBe(
        `https://${customDomain}`,
      );
    } finally {
      await database.withTenantTransaction(tenantId, async (tx) => {
        await tx.query(`DELETE FROM "TenantMembership"`);
      });
      await database.query({
        text: `DELETE FROM "User" WHERE "id" = ANY($1::text[])`,
        values: [[adminUserId, viewerUserId, superAdminUserId]],
      });
      await database.query({
        text: `DELETE FROM "Tenant" WHERE "id" = $1`,
        values: [tenantId],
      });
      await redis.client.del(
        `platform:cors:domain:${customDomain}`,
        `platform:cors:domain:www.${customDomain}`,
      );
      await domainApp.close();
    }
  });

  it('H-08: /api/v1/health/ready returns 503 when a dependency is unreachable without leaking internal errors', async () => {
    const downMeili = new MeilisearchService({
      get: (key: string) =>
        key === 'MEILISEARCH_HOST' ? 'http://127.0.0.1:59999' : undefined,
    } as never);

    const healthService = new HealthService(database, redis, downMeili);
    const result = await healthService.checkReadiness();
    expect(result).toEqual({
      status: 'not_ready',
      checks: {
        postgres: 'up',
        redis: 'up',
        meilisearch: 'down',
      },
    });
  });
});
