import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Queue, UnrecoverableError, Worker, type Job } from 'bullmq';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.config.js';
import { createTestAuthToken, TEST_AUTH_SECRET } from './native-auth.helper.js';
import { DatabaseService } from '../src/database/database.service.js';
import { RedisService } from '../src/redis/redis.service.js';
import {
  ARTICLES_INDEX,
  MeilisearchService,
} from '../src/search/meilisearch.service.js';
import { R2Service } from '../src/storage/r2.service.js';
import { DefaultProcessor } from '../src/queues/default.processor.js';
import {
  TenantQueueService,
  type TenantJobPayload,
} from '../src/queues/tenant-queue.service.js';

describe('Stage 2 Final Architecture & 3-Tenant Isolation Validation (e2e)', () => {
  let app: NestExpressApplication;
  let database: DatabaseService;
  let redis: RedisService;
  let meili: MeilisearchService;
  let r2: R2Service;

  const suffix = Date.now().toString();
  const domainA = `portal-a-${suffix}.example`;
  const domainBExpired = `portal-b-expired-${suffix}.example`;
  const domainCUnverified = `portal-c-unverified-${suffix}.example`;

  let tenantAId: string;
  let tenantBId: string;
  let tenantCId: string;
  let userAId: string;
  let userBId: string;
  let userCId: string;
  let tokenA: string;
  const previousAuthSecret = process.env.AUTH_ACCESS_TOKEN_SECRET;

  beforeAll(async () => {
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
    meili = app.get(MeilisearchService);
    r2 = new R2Service(
      new ConfigService({
        R2_ACCOUNT_ID: 'acc',
        R2_ACCESS_KEY_ID: 'key',
        R2_SECRET_ACCESS_KEY: 'secret',
        R2_BUCKET_NAME: 'news-bucket',
      }),
    );

    tenantAId = `tenant-a-${suffix}`.slice(0, 64);
    tenantBId = `tenant-b-${suffix}`.slice(0, 64);
    tenantCId = `tenant-c-${suffix}`.slice(0, 64);
    userAId = `user-a-${suffix}`.slice(0, 64);
    userBId = `user-b-${suffix}`.slice(0, 64);
    userCId = `user-c-${suffix}`.slice(0, 64);
    await database.query({
      text: `INSERT INTO "Tenant" ("id","slug","name","updatedAt")
             VALUES ($1,$2,'Tenant A',NOW()),($3,$4,'Tenant B',NOW()),($5,$6,'Tenant C',NOW())`,
      values: [tenantAId, `tenant-a-${suffix}`, tenantBId, `tenant-b-${suffix}`, tenantCId, `tenant-c-${suffix}`],
    });
    await database.query({
      text: `INSERT INTO "User" ("id","email","emailVerified","status","updatedAt")
             VALUES ($1,$2,false,'ACTIVE',NOW()),($3,$4,false,'ACTIVE',NOW()),($5,$6,false,'ACTIVE',NOW())`,
      values: [userAId, `a_${suffix}@example.com`, userBId, `b_${suffix}@example.com`, userCId, `c_${suffix}@example.com`],
    });
    await database.withTenantTransaction(tenantAId, async (tx) => {
      await tx.query(
        `INSERT INTO "TenantDomain" ("id","tenantId","domain","type","status","verificationStatus","routingStatus","sslStatus","verifiedAt","expiresAt","updatedAt")
         VALUES ($1,$2,$3,'CUSTOM','ACTIVE','VERIFIED','READY','ACTIVE',NOW(),NOW()+INTERVAL '1 day',NOW())`,
        [`domain-a-${suffix}`, tenantAId, domainA],
      );
      await tx.query(
        `INSERT INTO "TenantMembership" ("id","tenantId","userId","role","status","updatedAt")
         VALUES ($1,$2,$3,'ADMIN','ACTIVE',NOW())`,
        [`membership-a-${suffix}`, tenantAId, userAId],
      );
    });
    await database.withTenantTransaction(tenantBId, async (tx) => {
      await tx.query(
        `INSERT INTO "TenantDomain" ("id","tenantId","domain","type","status","verificationStatus","routingStatus","sslStatus","verifiedAt","expiresAt","updatedAt")
         VALUES ($1,$2,$3,'CUSTOM','ACTIVE','VERIFIED','READY','ACTIVE',NOW()-INTERVAL '2 days',NOW()-INTERVAL '1 day',NOW())`,
        [`domain-b-${suffix}`, tenantBId, domainBExpired],
      );
      await tx.query(
        `INSERT INTO "TenantMembership" ("id","tenantId","userId","role","status","updatedAt")
         VALUES ($1,$2,$3,'EDITOR','ACTIVE',NOW())`,
        [`membership-b-${suffix}`, tenantBId, userBId],
      );
    });
    await database.withTenantTransaction(tenantCId, async (tx) => {
      await tx.query(
        `INSERT INTO "TenantDomain" ("id","tenantId","domain","type","status","verificationStatus","routingStatus","sslStatus","updatedAt")
         VALUES ($1,$2,$3,'CUSTOM','PENDING','PENDING_DNS','PENDING','PENDING',NOW())`,
        [`domain-c-${suffix}`, tenantCId, domainCUnverified],
      );
      await tx.query(
        `INSERT INTO "TenantMembership" ("id","tenantId","userId","role","status","updatedAt")
         VALUES ($1,$2,$3,'VIEWER','ACTIVE',NOW())`,
        [`membership-c-${suffix}`, tenantCId, userCId],
      );
    });
    tokenA = await createTestAuthToken(database, userAId, `stage2-a-${suffix}`);
  });

  afterAll(async () => {
    for (const tid of [tenantAId, tenantBId, tenantCId]) {
      await database.withTenantTransaction(tid, async (tx) => {
        await tx.query(`DELETE FROM "Article"`);
        await tx.query(`DELETE FROM "TenantMembership"`);
      });
    }
    await database.query({
      text: `DELETE FROM "User" WHERE "id" = ANY($1::text[])`,
      values: [[userAId, userBId, userCId]],
    });
    await database.query({
      text: `DELETE FROM "Tenant" WHERE "id" = ANY($1::text[])`,
      values: [[tenantAId, tenantBId, tenantCId]],
    });
    await redis.client.del(
      `platform:cors:domain:${domainA}`,
      `platform:cors:domain:${domainBExpired}`,
      `platform:cors:domain:${domainCUnverified}`,
    );
    await app.close();
    process.env.AUTH_ACCESS_TOKEN_SECRET = previousAuthSecret;
  });

  it('1. Enforces 3-tenant PostgreSQL RLS isolation across Tenants A, B, and C', async () => {
    await database.withTenantTransaction(tenantAId, async (tx) => {
      await tx.query(
        `INSERT INTO "Article" ("id","tenantId","slug","title","updatedAt") VALUES ($1,$2,'story-1','Alpha Story',NOW())`,
        [`article-a-${suffix}`, tenantAId],
      );
    });
    await database.withTenantTransaction(tenantBId, async (tx) => {
      await tx.query(
        `INSERT INTO "Article" ("id","tenantId","slug","title","updatedAt") VALUES ($1,$2,'story-1','Beta Story',NOW())`,
        [`article-b-${suffix}`, tenantBId],
      );
    });
    await database.withTenantTransaction(tenantCId, async (tx) => {
      await tx.query(
        `INSERT INTO "Article" ("id","tenantId","slug","title","updatedAt") VALUES ($1,$2,'story-1','Gamma Story',NOW())`,
        [`article-c-${suffix}`, tenantCId],
      );
    });

    const aArticles = await database.withTenantTransaction(tenantAId, async (tx) =>
      (await tx.query<{ title: string }>(`SELECT "title" FROM "Article"`)).rows,
    );
    const bArticles = await database.withTenantTransaction(tenantBId, async (tx) =>
      (await tx.query<{ title: string }>(`SELECT "title" FROM "Article"`)).rows,
    );
    const cArticles = await database.withTenantTransaction(tenantCId, async (tx) =>
      (await tx.query<{ title: string }>(`SELECT "title" FROM "Article"`)).rows,
    );

    expect(aArticles.map((a) => a.title)).toEqual(['Alpha Story']);
    expect(bArticles.map((a) => a.title)).toEqual(['Beta Story']);
    expect(cArticles.map((a) => a.title)).toEqual(['Gamma Story']);

    // Cross-tenant reads & writes across all 3 tenants fail/return 0
    await database.withTenantTransaction(tenantAId, async (tx) => {
      const crossRead = await tx.query(
        `SELECT "id" FROM "Article" WHERE "tenantId" = $1`,
        [tenantBId],
      );
      expect(crossRead.rows).toHaveLength(0);
    });

    await database.withTenantTransaction(tenantBId, async (tx) => {
      await expect(tx.query(
        `INSERT INTO "Article" ("id","tenantId","slug","title","updatedAt")
         VALUES ($1,$2,'evil','Cross',NOW())`,
        [`article-cross-${suffix}`, tenantCId],
      )).rejects.toThrow(/row-level security policy/i);
    });

    await database.withTenantTransaction(tenantCId, async (tx) => {
      const updated = await tx.query(
        `UPDATE "Article" SET "title" = 'Tampered'
         WHERE "tenantId" = ANY($1::text[])`,
        [[tenantAId, tenantBId]],
      );
      expect(updated.rowCount).toBe(0);
    });
  });

  it('2. Enforces 3-tenant Redis, Meilisearch, and Cloudflare R2 isolation', async () => {
    // Redis
    await redis.setForTenant(tenantAId, 'feed', 'top', 'a-top', 30);
    await redis.setForTenant(tenantBId, 'feed', 'top', 'b-top', 30);
    await redis.setForTenant(tenantCId, 'feed', 'top', 'c-top', 30);
    await redis.invalidateTenantNamespace(tenantAId, 'feed');

    expect(await redis.getForTenant(tenantAId, 'feed', 'top')).toBeNull();
    expect(await redis.getForTenant(tenantBId, 'feed', 'top')).toBe('b-top');
    expect(await redis.getForTenant(tenantCId, 'feed', 'top')).toBe('c-top');
    await redis.delForTenant(tenantBId, 'feed', 'top');
    await redis.delForTenant(tenantCId, 'feed', 'top');

    // Meilisearch
    await meili.ensureArticleIndexSettings();
    const docIds = [`s2-a-${suffix}`, `s2-b-${suffix}`, `s2-c-${suffix}`];
    try {
      const tasks = await Promise.all([
        meili.indexDocumentForTenant(ARTICLES_INDEX, tenantAId, {
          id: docIds[0],
          title: `Global Summit ${suffix}`,
          status: 'PUBLISHED',
        }),
        meili.indexDocumentForTenant(ARTICLES_INDEX, tenantBId, {
          id: docIds[1],
          title: `Global Summit ${suffix}`,
          status: 'PUBLISHED',
        }),
        meili.indexDocumentForTenant(ARTICLES_INDEX, tenantCId, {
          id: docIds[2],
          title: `Global Summit ${suffix}`,
          status: 'PUBLISHED',
        }),
      ]);
      await Promise.all(tasks.map((t) => meili.client.tasks.waitForTask(t)));

      const hitsA = await meili.searchForTenant(
        ARTICLES_INDEX,
        tenantAId,
        `Global Summit ${suffix}`,
      );
      const hitsB = await meili.searchForTenant(
        ARTICLES_INDEX,
        tenantBId,
        `Global Summit ${suffix}`,
      );
      const hitsC = await meili.searchForTenant(
        ARTICLES_INDEX,
        tenantCId,
        `Global Summit ${suffix}`,
      );

      expect(hitsA.hits.map((h) => h.id)).toEqual([docIds[0]]);
      expect(hitsB.hits.map((h) => h.id)).toEqual([docIds[1]]);
      expect(hitsC.hits.map((h) => h.id)).toEqual([docIds[2]]);

      await expect(
        meili.deleteDocumentForTenant(ARTICLES_INDEX, tenantAId, docIds[2]),
      ).rejects.toThrow(ForbiddenException);
    } finally {
      const delTask = await meili.client
        .index(ARTICLES_INDEX)
        .deleteDocuments(docIds);
      await meili.client.tasks.waitForTask(delTask);
    }

    // R2 key prefixes
    const keyA = r2.buildTenantObjectKey(tenantAId, 'media/cover.webp');
    const keyB = r2.buildTenantObjectKey(tenantBId, 'media/cover.webp');
    expect(keyA).toBe(`tenants/${tenantAId}/media/cover.webp`);
    expect(() => r2.assertTenantKeyOwnership(tenantCId, keyA)).toThrow(
      ForbiddenException,
    );
    expect(() => r2.assertTenantKeyOwnership(tenantAId, keyB)).toThrow(
      ForbiddenException,
    );
  });

  it('3. Validates BullMQ retry behavior, unrecoverable cross-tenant rejection, and failed job handling', async () => {
    const queueName = `stage2-retry-${suffix}`;
    const queue = new Queue(queueName, {
      connection: {
        host: process.env.REDIS_HOST ?? '127.0.0.1',
        port: Number(process.env.REDIS_PORT ?? 6379),
      },
    });
    const queueService = new TenantQueueService(queue, database);
    const processor = new DefaultProcessor(queueService);

    let transientAttempts = 0;
    let transientSucceeded = false;
    let unrecoverableAttempts = 0;
    let failedEventSeen = false;

    const worker = new Worker<TenantJobPayload>(
      queueName,
      async (job: Job<TenantJobPayload>) => {
        if (job.name === 'transient-flaky') {
          transientAttempts += 1;
          await processor.process(job);
          if (transientAttempts === 1) {
            throw new Error('Simulated transient downstream timeout');
          }
          transientSucceeded = true;
          return;
        }
        if (job.name === 'unauthorized-cross-tenant') {
          unrecoverableAttempts += 1;
          await processor.process(job);
        }
      },
      {
        connection: {
          host: process.env.REDIS_HOST ?? '127.0.0.1',
          port: Number(process.env.REDIS_PORT ?? 6379),
        },
      },
    );

    worker.on('failed', (_job, err) => {
      if (
        err instanceof UnrecoverableError ||
        err.message.includes('not an active member')
      ) {
        failedEventSeen = true;
      }
    });

    try {
      await queueService.enqueueForTenant(
        'transient-flaky',
        tenantAId,
        { step: 'sync' },
        userAId,
        { attempts: 3, backoff: { type: 'fixed', delay: 50 } },
      );

      // Tampered job bypassing producer check must fail immediately with UnrecoverableError (no retries)
      await queue.add(
        'unauthorized-cross-tenant',
        { tenantId: tenantBId, initiatedByUserId: userAId, data: {} },
        { attempts: 3, backoff: { type: 'fixed', delay: 50 } },
      );

      await new Promise((resolve) => setTimeout(resolve, 1500));

      expect(transientAttempts).toBe(2);
      expect(transientSucceeded).toBe(true);
      expect(unrecoverableAttempts).toBe(1); // Did NOT retry UnrecoverableError
      expect(failedEventSeen).toBe(true);
    } finally {
      await worker.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });

  it('4. Validates custom domain expiry, dynamic CORS, spoofed headers, RBAC, rate limiting, and health isolation', async () => {
    // Verified non-expired domain A allowed; expired B and unverified C rejected
    const corsA = await request(app.getHttpServer())
      .options('/api/v1/health/live')
      .set('Origin', `https://${domainA}`)
      .set('Access-Control-Request-Method', 'GET');
    expect(corsA.headers['access-control-allow-origin']).toBe(
      `https://${domainA}`,
    );

    const corsB = await request(app.getHttpServer())
      .options('/api/v1/health/live')
      .set('Origin', `https://${domainBExpired}`)
      .set('Access-Control-Request-Method', 'GET');
    expect(corsB.headers['access-control-allow-origin']).toBeUndefined();

    const corsC = await request(app.getHttpServer())
      .options('/api/v1/health/live')
      .set('Origin', `https://${domainCUnverified}`)
      .set('Access-Control-Request-Method', 'GET');
    expect(corsC.headers['access-control-allow-origin']).toBeUndefined();

    // Header spoofing rejected even on public route and even when pointing at verified domainA
    await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Host', domainA)
      .set('x-tenant-slug', `tenant-b-${suffix}`)
      .expect(403);

    // Cross-tenant RBAC check: user A cannot operate on tenant B's host.
    await request(app.getHttpServer())
      .post('/api/v1/tenants/domains/challenge')
      .set('Host', `tenant-b-${suffix}.localhost`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ domain: 'hijack.example.org' })
      .expect(403);

    // Health endpoints disclose no tenant metadata or internal connection strings
    const readyRes = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);
    expect(Object.keys(readyRes.body).sort()).toEqual(['checks', 'status']);
    expect(JSON.stringify(readyRes.body)).not.toContain('whitelabel_app');
    expect(JSON.stringify(readyRes.body)).not.toContain('5435');

    // Rate limiting: webhook route enforces @Throttle({ default: { limit: 60, ttl: 60_000 } })
    let saw429 = false;
    for (let i = 0; i < 65; i += 1) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/webhooks/razorpay')
        .send({});
      if (res.status === 429) {
        saw429 = true;
        break;
      }
    }
    expect(saw429).toBe(true);
  });

  it('5. Verifies PostgreSQL indexes, constraints, and RLS policies via system catalogs', async () => {
    const indexes = await database.query<{ indexname: string }>({
      text: `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
    });
    const names = indexes.rows.map((i) => i.indexname);
    expect(names).toContain('Article_tenantId_slug_key');
    expect(names).toContain('Article_tenantId_status_idx');
    expect(names).toContain('TenantMembership_tenantId_userId_key');
    expect(names).toContain('WebhookEvent_provider_eventId_key');

    const policies = await database.query<{
      tablename: string;
      policyname: string;
    }>({
      text: `SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public'`,
    });
    expect(policies.rows).toEqual(
      expect.arrayContaining([
        { tablename: 'Article', policyname: 'article_tenant_isolation' },
        {
          tablename: 'TenantMembership',
          policyname: 'tenant_membership_isolation',
        },
      ]),
    );
  });
});
