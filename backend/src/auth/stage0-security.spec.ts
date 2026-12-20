import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { UnrecoverableError, type Job, type Queue } from 'bullmq';
import { AppController } from '../app.controller.js';
import { AppModule } from '../app.module.js';
import { HealthController } from '../health/health.controller.js';
import { PublicSiteController } from '../public-site/public-site.controller.js';
import { DatabaseService } from '../database/database.service.js';
import { RedisService } from '../redis/redis.service.js';
import {
  MeilisearchService,
  ARTICLES_INDEX,
} from '../search/meilisearch.service.js';
import { R2Service } from '../storage/r2.service.js';
import {
  TenantQueueService,
  type TenantJobPayload,
} from '../queues/tenant-queue.service.js';
import { DefaultProcessor } from '../queues/default.processor.js';
import { AuthGuard } from './auth.guard.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { ROLES_KEY } from './roles.decorator.js';
import { PLATFORM_ROLES_KEY } from './platform-roles.decorator.js';
import {
  TenantMiddleware,
  type AuthenticatedRequest,
} from './tenant.middleware.js';

function createMockRequest(
  headers: Record<string, string | undefined>,
  overrides: Partial<AuthenticatedRequest> = {},
): AuthenticatedRequest {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined) {
      normalized[k.toLowerCase()] = v;
    }
  }

  return {
    header: (name: string) => normalized[name.toLowerCase()],
    ...overrides,
  } as unknown as AuthenticatedRequest;
}

function createExecutionContext(
  request: AuthenticatedRequest,
  metadata: {
    isPublic?: boolean;
    roles?: string[];
    platformRoles?: string[];
  } = {},
): ExecutionContext {
  const handler = () => {};
  class TestController {}

  if (metadata.isPublic !== undefined) {
    Reflect.defineMetadata(IS_PUBLIC_KEY, metadata.isPublic, handler);
  }
  if (metadata.roles !== undefined) {
    Reflect.defineMetadata(ROLES_KEY, metadata.roles, handler);
  }
  if (metadata.platformRoles !== undefined) {
    Reflect.defineMetadata(PLATFORM_ROLES_KEY, metadata.platformRoles, handler);
  }

  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
    getHandler: () => handler,
    getClass: () => TestController,
  } as unknown as ExecutionContext;
}

describe('Stage 0 Multi-Tenant Security Verification', () => {
  describe('3. Spoofed Tenant Headers & Custom Domain Verification', () => {
    it('3a. TenantMiddleware rejects x-tenant-id, x-tenant-slug, and x-tenant-host', async () => {
      const databaseMock = { query: vi.fn() } as unknown as DatabaseService;
      const middleware = new TenantMiddleware(databaseMock);

      for (const spoofHeader of [
        'x-tenant-id',
        'x-tenant-slug',
        'x-tenant-host',
      ]) {
        const req = createMockRequest({
          host: 'tenant-a.newsplatform.com',
          [spoofHeader]: 'tenant-b',
        });

        await expect(middleware.use(req, {} as never, vi.fn())).rejects.toThrow(
          ForbiddenException,
        );
      }
    });

    it('3b. AuthGuard rejects spoofed tenant headers even on @Public() routes', async () => {
      const guard = new AuthGuard(new Reflector(), {} as DatabaseService);

      const req = createMockRequest({ 'x-tenant-slug': 'tenant-b' });
      const ctx = createExecutionContext(req, { isPublic: true });

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('3c. TenantMiddleware rejects custom domains until registry routing and SSL are ready', async () => {
      const query = vi.fn().mockResolvedValue({
        rows: [{
          id: 'tenant-a',
          slug: 'tenant-a',
          type: 'CUSTOM',
          status: 'PENDING',
          verificationStatus: 'VERIFIED',
          routingStatus: 'PENDING',
          sslStatus: 'PENDING',
          expiresAt: new Date(Date.now() + 86_400_000),
          tenantStatus: 'ACTIVE',
        }],
      });
      const middleware = new TenantMiddleware({
        query,
      } as unknown as DatabaseService);

      const req = createMockRequest({ host: 'daily.co.uk' });
      const next = vi.fn();
      await expect(middleware.use(req, {} as never, next)).rejects.toThrow(
        ForbiddenException,
      );

      expect(query).toHaveBeenCalledWith(
        expect.objectContaining({ values: ['daily.co.uk'] }),
      );
      expect(req.tenantCandidate).toBeUndefined();
      expect(next).not.toHaveBeenCalled();
    });

    it('3d. TenantMiddleware resolves a registered custom domain from Origin for API requests', async () => {
      const query = vi.fn().mockImplementation(({ values }) => ({
        rows:
          values[0] === 'daily.example.com'
            ? [{
                id: 'tenant-a',
                slug: 'tenant-a',
                type: 'CUSTOM',
                status: 'ACTIVE',
                verificationStatus: 'VERIFIED',
                routingStatus: 'READY',
                sslStatus: 'ACTIVE',
                expiresAt: new Date(Date.now() + 86_400_000),
                tenantStatus: 'ACTIVE',
              }]
            : [],
      }));
      const middleware = new TenantMiddleware({
        query,
      } as unknown as DatabaseService);
      const req = createMockRequest({
        host: 'api.example.net',
        origin: 'https://daily.example.com',
      });
      const next = vi.fn();

      await middleware.use(req, {} as never, next);

      expect(query).toHaveBeenLastCalledWith(
        expect.objectContaining({ values: ['daily.example.com'] }),
      );
      expect(req.tenantCandidate).toEqual({
        id: 'tenant-a',
        slug: 'tenant-a',
        host: 'daily.example.com',
        resolvedBy: 'custom_domain',
      });
      expect(next).toHaveBeenCalledOnce();
    });
  });

  describe('6. Redis Tenant Key Isolation', () => {
    it('6. Scopes keys per tenant and restricts invalidation to tenant namespace', async () => {
      const store = new Map<string, string>();
      const redis = new RedisService(new ConfigService());

      // Swap underlying socket operations with an in-memory map on the real RedisService wrapper
      const mockClient = {
        status: 'end',
        get: vi.fn(async (k: string) => store.get(k) ?? null),
        set: vi.fn(async (k: string, v: string) => {
          store.set(k, v);
          return 'OK' as const;
        }),
        del: vi.fn(async (k: string) => (store.delete(k) ? 1 : 0)),
        scan: vi.fn(async (_cursor: string, _m: string, pattern: string) => {
          const prefix = pattern.replace(/\*$/, '');
          const matched = [...store.keys()].filter((k) => k.startsWith(prefix));
          return ['0', matched] as [string, string[]];
        }),
        unlink: vi.fn(async (...keys: string[]) => {
          let count = 0;
          for (const k of keys) {
            if (store.delete(k)) count += 1;
          }
          return count;
        }),
        quit: vi.fn(),
      };
      Object.assign(redis, { client: mockClient });

      await redis.setForTenant('tenant-a', 'articles', 'home', 'a-data');
      await redis.setForTenant('tenant-b', 'articles', 'home', 'b-data');

      expect(await redis.getForTenant('tenant-a', 'articles', 'home')).toBe(
        'a-data',
      );
      expect(await redis.getForTenant('tenant-b', 'articles', 'home')).toBe(
        'b-data',
      );

      // Reject wildcard/traversal key attempts
      expect(() => redis.buildTenantKey('tenant-a', 'articles', '*')).toThrow(
        ForbiddenException,
      );

      const invalidated = await redis.invalidateTenantNamespace(
        'tenant-a',
        'articles',
      );
      expect(invalidated).toBe(1);
      expect(
        await redis.getForTenant('tenant-a', 'articles', 'home'),
      ).toBeNull();
      expect(await redis.getForTenant('tenant-b', 'articles', 'home')).toBe(
        'b-data',
      );
    });
  });

  describe('7. Meilisearch Tenant Filter Isolation', () => {
    it('7. Forces tenantId filter on searches and rejects cross-tenant indexing/deletion', async () => {
      const searchMock = vi.fn().mockResolvedValue({ hits: [] });
      const addDocumentsMock = vi.fn().mockResolvedValue({ taskUid: 1 });
      const getDocumentMock = vi.fn().mockResolvedValue({
        id: 'art-b-1',
        tenantId: 'tenant-b',
      });
      const deleteDocumentMock = vi.fn();

      const meili = new MeilisearchService(new ConfigService());
      Object.assign(meili, {
        client: {
          index: vi.fn(() => ({
            search: searchMock,
            addDocuments: addDocumentsMock,
            getDocument: getDocumentMock,
            deleteDocument: deleteDocumentMock,
          })),
        },
      });

      await meili.searchForTenant(ARTICLES_INDEX, 'tenant-a', 'breaking', {
        filter: 'status = "PUBLISHED"',
      });
      expect(searchMock).toHaveBeenCalledWith('breaking', {
        filter: '(tenantId = "tenant-a") AND (status = "PUBLISHED")',
      });

      await expect(
        meili.indexDocumentForTenant(ARTICLES_INDEX, 'tenant-a', {
          id: 'doc-1',
          tenantId: 'tenant-b',
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        meili.deleteDocumentForTenant(ARTICLES_INDEX, 'tenant-a', 'art-b-1'),
      ).rejects.toThrow(ForbiddenException);
      expect(deleteDocumentMock).not.toHaveBeenCalled();
    });
  });

  describe('8. BullMQ Background Job Tenant Validation & Cloudflare R2 Key Isolation', () => {
    it('8a. DefaultProcessor rejects missing, inactive, or unauthorized tenant jobs', async () => {
      const databaseMock = {
        query: vi.fn().mockResolvedValue({ rows: [] }),
        withTenantTransaction: vi.fn(),
      } as unknown as DatabaseService;

      const queueService = new TenantQueueService(
        { add: vi.fn() } as unknown as Queue,
        databaseMock,
      );
      const processor = new DefaultProcessor(queueService);

      await expect(
        processor.process({
          id: '1',
          name: 'index-article',
          data: {} as TenantJobPayload,
        } as Job<TenantJobPayload>),
      ).rejects.toThrow(UnrecoverableError);

      await expect(
        processor.process({
          id: '2',
          name: 'index-article',
          data: { tenantId: 'tenant-suspended', data: {} },
        } as Job<TenantJobPayload>),
      ).rejects.toThrow(UnrecoverableError);
    });

    it('8b. R2Service enforces tenant key prefixes, rejects traversal, and blocks HTML uploads', async () => {
      const r2 = new R2Service(
        new ConfigService({
          R2_ACCOUNT_ID: 'acc',
          R2_ACCESS_KEY_ID: 'key',
          R2_SECRET_ACCESS_KEY: 'secret',
          R2_BUCKET_NAME: 'news-media',
        }),
      );

      expect(r2.buildTenantObjectKey('tenant-a', 'images/hero.webp')).toBe(
        'tenants/tenant-a/images/hero.webp',
      );
      expect(() =>
        r2.buildTenantObjectKey('tenant-a', '../tenant-b/secret.png'),
      ).toThrow(ForbiddenException);
      expect(() =>
        r2.assertTenantKeyOwnership('tenant-a', 'tenants/tenant-b/hero.png'),
      ).toThrow(ForbiddenException);

      await expect(
        r2.createPresignedUploadUrl('tenant-a', 'xss.html', 'text/html'),
      ).rejects.toThrow(BadRequestException);
      expect(() =>
        r2.getPublicObjectUrl('tenant-a', 'tenants/tenant-a/logo.png'),
      ).toThrow(ServiceUnavailableException);

      const publicR2 = new R2Service(
        new ConfigService({
          R2_ACCOUNT_ID: 'acc',
          R2_ACCESS_KEY_ID: 'key',
          R2_SECRET_ACCESS_KEY: 'secret',
          R2_BUCKET_NAME: 'news-media',
          R2_PUBLIC_URL: 'https://cdn.example.com/',
        }),
      );
      expect(
        publicR2.getPublicObjectUrl(
          'tenant-a',
          'tenants/tenant-a/brand/logo/logo.png',
        ),
      ).toBe(
        'https://cdn.example.com/tenants/tenant-a/brand/logo/logo.png',
      );
    });
  });

  describe('9. PostgreSQL RLS Migration & Transaction Context Contract', () => {
    it('9. Migration enforces FORCE ROW LEVEL SECURITY and withTenantTransaction sets local GUC', async () => {
      const migrationSql = readFileSync(
        join(
          process.cwd(),
          'sql/migrations/20261130000000_stage0_security_rls/migration.sql',
        ),
        'utf8',
      );

      expect(migrationSql).toContain(
        'ALTER TABLE "Article" ENABLE ROW LEVEL SECURITY',
      );
      expect(migrationSql).toContain(
        'ALTER TABLE "Article" FORCE ROW LEVEL SECURITY',
      );
      expect(migrationSql).toContain(
        `current_setting('app.current_tenant_id', true)`,
      );
      expect(migrationSql).toContain(
        'ALTER TABLE "TenantMembership" ENABLE ROW LEVEL SECURITY',
      );
      expect(migrationSql).toContain(
        'ALTER TABLE "TenantMembership" FORCE ROW LEVEL SECURITY',
      );

      const client = {
        query: vi.fn().mockResolvedValue({ rows: [], rowCount: 1 }),
        release: vi.fn(),
      };
      const pool = {
        connect: vi.fn().mockResolvedValue(client),
      };
      const database = new DatabaseService(pool as never);

      await database.withTenantTransaction('tenant-a', async (tx) => {
        await tx.query('SELECT 1');
      });

      expect(client.query).toHaveBeenCalledWith(
        expect.objectContaining({
          text: expect.stringContaining('set_config'),
          values: ['tenant-a'],
        }),
      );
      expect(client.query).toHaveBeenCalledWith('COMMIT');
    });

    it('custom-domain migration fails closed on legacy rows and preserves application-role boundaries', () => {
      const migrationSql = readFileSync(
        join(
          process.cwd(),
          'sql/migrations/20261203000000_custom_domain_only/migration.sql',
        ),
        'utf8',
      );

      expect(migrationSql).toContain('RAISE EXCEPTION');
      expect(migrationSql).toContain(`"type"::TEXT = 'SUBDOMAIN'`);
      expect(migrationSql).toContain(`"type" = 'CUSTOM'`);
      expect(migrationSql).toContain(`"routingStatus" = 'READY'`);
      expect(migrationSql).toContain(`"sslStatus" = 'ACTIVE'`);
      expect(migrationSql).toContain(
        'DROP POLICY IF EXISTS "tenant_domain_public_host_resolution"',
      );
      expect(migrationSql).not.toContain('GRANT ');
      expect(migrationSql).not.toContain('BYPASSRLS');
      expect(migrationSql).not.toContain('DISABLE ROW LEVEL SECURITY');
    });
  });

  describe('10. Public vs. Protected Routes (Fail-Closed Default)', () => {
    it('10. Registers AuthGuard globally and limits public access to approved controllers', async () => {
      const providers = Reflect.getMetadata('providers', AppModule) as Array<{
        provide?: unknown;
        useClass?: unknown;
      }>;
      const hasAuthAppGuard = providers.some(
        (p) => p?.provide === APP_GUARD && p?.useClass === AuthGuard,
      );
      expect(hasAuthAppGuard).toBe(true);

      const reflector = new Reflector();
      const getHelloHandler = Object.getOwnPropertyDescriptor(
        AppController.prototype,
        'getHello',
      )?.value as (...args: unknown[]) => unknown;

      expect(reflector.get<boolean>(IS_PUBLIC_KEY, getHelloHandler)).toBe(true);
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, HealthController)).toBe(
        true,
      );
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, PublicSiteController)).toBe(
        true,
      );

      const guard = new AuthGuard(reflector, {} as DatabaseService);

      // Protected route without Bearer token fails closed (401)
      const protectedReq = createMockRequest({});
      await expect(
        guard.canActivate(createExecutionContext(protectedReq)),
      ).rejects.toThrow(UnauthorizedException);

      // Public route allows unauthenticated access
      const publicReq = createMockRequest(
        {},
        {
          tenantCandidate: {
            id: 'tenant-a',
            slug: 'tenant-a',
            host: 'daily.example.com',
            resolvedBy: 'custom_domain',
          },
        },
      );
      await expect(
        guard.canActivate(
          createExecutionContext(publicReq, { isPublic: true }),
        ),
      ).resolves.toBe(true);
      expect(publicReq.tenant).toMatchObject({
        id: 'tenant-a',
        host: 'daily.example.com',
        isPublicCandidate: true,
      });
    });
  });
});
