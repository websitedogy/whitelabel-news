import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, UnrecoverableError, Worker, type Job } from 'bullmq';
import { Pool } from 'pg';
import { DatabaseService } from '../src/database/database.service.js';
import { RedisService } from '../src/redis/redis.service.js';
import {
  ARTICLES_INDEX,
  MeilisearchService,
} from '../src/search/meilisearch.service.js';
import { DefaultProcessor } from '../src/queues/default.processor.js';
import {
  TenantQueueService,
  type TenantJobPayload,
} from '../src/queues/tenant-queue.service.js';

describe('Live Infrastructure Tenant Isolation (e2e)', () => {
  const redisHost = process.env.REDIS_HOST ?? '127.0.0.1';
  const redisPort = Number(process.env.REDIS_PORT ?? 6379);
  const meiliHost = process.env.MEILISEARCH_HOST ?? 'http://127.0.0.1:7700';
  const meiliApiKey =
    process.env.MEILISEARCH_API_KEY ?? 'dev_meili_master_key_change_me';
  const databaseUrl = process.env.DATABASE_URL;

  it('verifies live Meilisearch /health, API key auth, tenant indexing, mandatory filtering, and cross-tenant isolation', async () => {
    const meili = new MeilisearchService(
      new ConfigService({
        MEILISEARCH_HOST: meiliHost,
        MEILISEARCH_API_KEY: meiliApiKey,
      }),
    );

    // 1. /health endpoint
    const health = await meili.client.health();
    expect(health.status).toBe('available');

    // 2. API key authentication enforced
    const unauthClient = new MeilisearchService(
      new ConfigService({
        MEILISEARCH_HOST: meiliHost,
        MEILISEARCH_API_KEY: 'invalid_key',
      }),
    );
    await expect(unauthClient.client.getIndexes()).rejects.toThrow();

    // 3. Index settings + tenant-scoped indexing & search
    await meili.ensureArticleIndexSettings();

    const suffix = Date.now().toString();
    const docAId = `art-a-${suffix}`;
    const docBId = `art-b-${suffix}`;

    try {
      const t1 = await meili.indexDocumentForTenant(
        ARTICLES_INDEX,
        'tenant-a',
        {
          id: docAId,
          title: `Election Headline ${suffix}`,
          status: 'PUBLISHED',
        },
      );
      const t2 = await meili.indexDocumentForTenant(
        ARTICLES_INDEX,
        'tenant-b',
        {
          id: docBId,
          title: `Election Headline ${suffix}`,
          status: 'PUBLISHED',
        },
      );
      const done1 = await meili.client.tasks.waitForTask(t1);
      const done2 = await meili.client.tasks.waitForTask(t2);
      expect(done1.status).toBe('succeeded');
      expect(done2.status).toBe('succeeded');

      const resultsA = await meili.searchForTenant(
        ARTICLES_INDEX,
        'tenant-a',
        `Election Headline ${suffix}`,
      );
      expect(resultsA.hits.map((h) => h.id)).toEqual([docAId]);

      const resultsB = await meili.searchForTenant(
        ARTICLES_INDEX,
        'tenant-b',
        `Election Headline ${suffix}`,
      );
      expect(resultsB.hits.map((h) => h.id)).toEqual([docBId]);

      // 4. Cross-tenant delete rejected
      await expect(
        meili.deleteDocumentForTenant(ARTICLES_INDEX, 'tenant-a', docBId),
      ).rejects.toThrow(ForbiddenException);
    } finally {
      const delTask = await meili.client
        .index(ARTICLES_INDEX)
        .deleteDocuments([docAId, docBId]);
      await meili.client.tasks.waitForTask(delTask);
    }
  });

  it('verifies live Redis tenant isolation and BullMQ worker PostgreSQL membership validation', async () => {
    if (!databaseUrl) {
      throw new Error(
        'DATABASE_URL must be configured for infrastructure isolation E2E tests.',
      );
    }
    const redis = new RedisService(
      new ConfigService({
        REDIS_HOST: redisHost,
        REDIS_PORT: String(redisPort),
      }),
    );

    const queueName = `stage0-e2e-${Date.now()}`;
    const queue = new Queue(queueName, {
      connection: { host: redisHost, port: redisPort },
    });

    const suffix = Date.now().toString();
    const database = new DatabaseService(
      new Pool({ connectionString: databaseUrl, max: 1 }),
    );
    const tenantAId = `bull-a-${suffix}`.slice(0, 64);
    const tenantBId = `bull-b-${suffix}`.slice(0, 64);
    const userAId = `bull-user-${suffix}`.slice(0, 64);
    await database.query({
      text: `INSERT INTO "Tenant" ("id", "slug", "name", "updatedAt")
             VALUES ($1, $2, 'BullMQ Tenant A', NOW()),
                    ($3, $4, 'BullMQ Tenant B', NOW())`,
      values: [tenantAId, `bull-a-${suffix}`, tenantBId, `bull-b-${suffix}`],
    });
    await database.query({
      text: `INSERT INTO "User" ("id", "email", "updatedAt")
             VALUES ($1, $2, NOW())`,
      values: [userAId, `bull_${suffix}@example.com`],
    });
    await database.withTenantTransaction(tenantAId, async (tx) => {
      await tx.query(
        `INSERT INTO "TenantMembership"
         ("id", "tenantId", "userId", "role", "status", "updatedAt")
         VALUES ($1, $2, $3, 'EDITOR', 'ACTIVE', NOW())`,
        [`bull-membership-${suffix}`, tenantAId, userAId],
      );
    });
    const tenantQueueService = new TenantQueueService(queue, database);
    const processor = new DefaultProcessor(tenantQueueService);

    const processedTenants: string[] = [];
    const failedMessages: string[] = [];

    const worker = new Worker<TenantJobPayload>(
      queueName,
      async (job: Job<TenantJobPayload>) => {
        await processor.process(job);
        processedTenants.push(job.data.tenantId);
      },
      { connection: { host: redisHost, port: redisPort } },
    );

    worker.on('failed', (_job, err) => {
      failedMessages.push(err.message);
    });

    try {
      // Redis live tenant key isolation
      await redis.setForTenant(tenantAId, 'cache', 'item', 'val-a', 30);
      await redis.setForTenant(tenantBId, 'cache', 'item', 'val-b', 30);
      expect(await redis.getForTenant(tenantAId, 'cache', 'item')).toBe(
        'val-a',
      );
      expect(await redis.getForTenant(tenantBId, 'cache', 'item')).toBe(
        'val-b',
      );
      await redis.invalidateTenantNamespace(tenantAId, 'cache');
      expect(await redis.getForTenant(tenantAId, 'cache', 'item')).toBeNull();
      expect(await redis.getForTenant(tenantBId, 'cache', 'item')).toBe(
        'val-b',
      );
      await redis.delForTenant(tenantBId, 'cache', 'item');

      // Authorized BullMQ job passes worker membership validation
      await tenantQueueService.enqueueForTenant(
        'sync-article',
        tenantAId,
        { articleId: 'a1' },
        userAId,
      );

      // Enqueueing for Tenant B by User A (no membership in B) is rejected at enqueue time
      await expect(
        tenantQueueService.enqueueForTenant(
          'sync-article',
          tenantBId,
          { articleId: 'b1' },
          userAId,
        ),
      ).rejects.toThrow(ForbiddenException);

      // Raw unauthorized payload pushed directly onto queue is rejected by DefaultProcessor with UnrecoverableError
      await queue.add('tampered-job', {
        tenantId: tenantBId,
        initiatedByUserId: userAId,
        data: { articleId: 'b1' },
      });

      await new Promise((resolve) => setTimeout(resolve, 1200));

      expect(processedTenants).toEqual([tenantAId]);
      expect(
        failedMessages.some((m) => m.includes('not an active member')),
      ).toBe(true);

      // Verify direct processor call throws UnrecoverableError
      await expect(
        processor.process({
          id: 'direct-tamper',
          name: 'tampered',
          data: {
            tenantId: tenantBId,
            initiatedByUserId: userAId,
            data: {},
          },
        } as Job<TenantJobPayload>),
      ).rejects.toThrow(UnrecoverableError);
    } finally {
      await worker.close();
      await queue.obliterate({ force: true });
      await queue.close();
      await redis.onModuleDestroy();
      await database.withTenantTransaction(tenantAId, async (tx) => {
        await tx.query(`DELETE FROM "TenantMembership"`);
      });
      await database.query({
        text: `DELETE FROM "User" WHERE "id" = $1`,
        values: [userAId],
      });
      await database.query({
        text: `DELETE FROM "Tenant" WHERE "id" = ANY($1::text[])`,
        values: [[tenantAId, tenantBId]],
      });
      await database.onModuleDestroy();
    }
  });
});
