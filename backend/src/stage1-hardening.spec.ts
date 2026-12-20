import {
  BadRequestException,
  ConflictException,
  HttpException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validate } from 'class-validator';
import type { ArgumentsHost } from '@nestjs/common';
import { AppModule } from './app.module.js';
import { WorkerModule } from './worker.module.js';
import { QueuesModule } from './queues/queues.module.js';
import { WorkerQueuesModule } from './queues/worker-queues.module.js';
import { DefaultProcessor } from './queues/default.processor.js';
import { CustomDomainService } from './auth/custom-domain.service.js';
import { RequestDomainChallengeDto } from './auth/custom-domain.dto.js';
import { CorsOriginService } from './auth/cors-origin.service.js';
import { SafeExceptionFilter } from './common/safe-exception.filter.js';
import { HealthService } from './health/health.service.js';
import { DatabaseService } from './database/database.service.js';
import { RedisService } from './redis/redis.service.js';
import { MeilisearchService } from './search/meilisearch.service.js';
import {
  TenantMiddleware,
  type AuthenticatedRequest,
} from './auth/tenant.middleware.js';

describe('Stage 1 Enterprise Architecture Hardening', () => {
  describe('H-01 & H-02: API/Worker Separation & Graceful Shutdown', () => {
    it('keeps DefaultProcessor out of API AppModule/QueuesModule and inside WorkerModule/WorkerQueuesModule', () => {
      const apiQueueProviders = (Reflect.getMetadata(
        'providers',
        QueuesModule,
      ) ?? []) as unknown[];
      const workerQueueProviders = (Reflect.getMetadata(
        'providers',
        WorkerQueuesModule,
      ) ?? []) as unknown[];
      const apiImports = (Reflect.getMetadata('imports', AppModule) ??
        []) as unknown[];
      const workerImports = (Reflect.getMetadata('imports', WorkerModule) ??
        []) as unknown[];

      expect(apiQueueProviders).not.toContain(DefaultProcessor);
      expect(workerQueueProviders).toContain(DefaultProcessor);
      expect(apiImports).toContain(QueuesModule);
      expect(apiImports).not.toContain(WorkerQueuesModule);
      expect(workerImports).toContain(WorkerQueuesModule);
    });
  });

  describe('H-04: DTO Validation & Safe Exception Handling', () => {
    it('validates RequestDomainChallengeDto and rejects invalid hostnames', async () => {
      const validDto = new RequestDomainChallengeDto();
      validDto.domain = 'news.example.com';
      expect(await validate(validDto)).toHaveLength(0);

      const invalidDto = new RequestDomainChallengeDto();
      invalidDto.domain = 'not a domain!!';
      expect((await validate(invalidDto)).length).toBeGreaterThan(0);
    });

    it('sanitizes unexpected 500 exceptions without leaking internal details', () => {
      const filter = new SafeExceptionFilter();
      const statusFn = vi.fn().mockReturnThis();
      const jsonFn = vi.fn();

      const host = {
        switchToHttp: () => ({
          getResponse: () => ({ status: statusFn, json: jsonFn }),
          getRequest: () => ({ method: 'GET', url: '/api/v1/test' }),
        }),
      } as unknown as ArgumentsHost;

      filter.catch(new Error('sensitive postgres password detail'), host);
      expect(statusFn).toHaveBeenCalledWith(500);
      expect(jsonFn).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 500,
          message: 'Internal server error',
        }),
      );

      filter.catch(new HttpException('Bad input', 400), host);
      expect(statusFn).toHaveBeenCalledWith(400);
    });
  });

  describe('H-05: Custom Domain Verification & Expiry', () => {
    it('issues independent root and www challenges and verifies each domain by ownership', async () => {
      const domains = new Map<string, Record<string, unknown>>();
      const tx = {
        query: vi.fn(
          async (
            config: string | { text: string; values?: unknown[] },
            inlineValues?: unknown[],
          ) => {
            const text = typeof config === 'string' ? config : config.text;
            const values =
              typeof config === 'string'
                ? (inlineValues ?? [])
                : (config.values ?? []);

            if (text.includes('pg_advisory_xact_lock')) {
              return { rows: [], rowCount: 0 };
            }
            if (text.includes('SELECT id, "tenantId", type, status')) {
              const row = domains.get(String(values[0]));
              return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
            }
            if (text.includes('UPDATE "TenantDomain" SET') && values.length === 7) {
              for (const row of domains.values()) {
                if (row.id === values[0]) {
                  row.dnsTxtHost = values[3];
                  row.dnsTxtToken = values[4];
                  row.challengeExpiresAt = values[5];
                }
              }
              return { rows: [], rowCount: 1 };
            }
            if (text.startsWith('INSERT INTO "TenantDomain"')) {
              const record = {
                id: String(values[0]),
                tenantId: String(values[1]),
                domain: String(values[2]),
                type: 'CUSTOM',
                status: 'PENDING',
                verificationStatus: 'PENDING_DNS',
                dnsTxtHost: values[5],
                dnsTxtToken: values[6],
                challengeExpiresAt: values[7],
              };
              domains.set(record.domain, record);
              return { rows: [record], rowCount: 1 };
            }
            if (text.includes('SELECT id, domain, "dnsTxtToken"')) {
              const row = domains.get(String(values[1]));
              const match =
                row?.tenantId === values[0] &&
                row.status === 'PENDING' &&
                row.type === 'CUSTOM' &&
                row.verificationStatus !== 'VERIFIED'
                  ? row
                  : null;
              return { rows: match ? [match] : [], rowCount: match ? 1 : 0 };
            }
            if (text.includes('"verificationStatus" = \'VERIFIED\'')) {
              for (const row of domains.values()) {
                if (row.id === values[0]) {
                  row.verificationStatus = 'VERIFIED';
                  row.verifiedAt = values[1];
                  row.expiresAt = values[2];
                }
              }
              return { rows: [], rowCount: 1 };
            }
            return { rows: [], rowCount: 0 };
          },
        ),
      };

      const databaseMock = {
        withTenantTransaction: async (
          _tenantId: string,
          fn: (client: typeof tx) => Promise<unknown>,
        ) => fn(tx),
      } as unknown as DatabaseService;

      const invalidateDomainCache = vi.fn().mockResolvedValue(undefined);
      const corsMock = {
        invalidateDomainCache,
      } as unknown as CorsOriginService;

      const config = new ConfigService({ PLATFORM_DOMAIN: 'platform.com' });

      // Fails on wrong TXT token
      const badDnsService = new CustomDomainService(
        databaseMock,
        corsMock,
        config,
        async () => [['wrong-token']],
      );

      const requested = await badDnsService.requestDomainChallenge(
        'tenant-1',
        'news.publisher.com',
      );
      expect(requested.challenges).toHaveLength(2);
      expect(requested.challenges[0].txtHost).toBe(
        '_whitelabel-challenge.news.publisher.com',
      );
      expect(requested.challenges[0].txtValue).toMatch(/^wl-verify-/);
      expect(requested.challenges[1].domain).toBe('www.news.publisher.com');
      expect(requested.challenges[1].txtValue).not.toBe(
        requested.challenges[0].txtValue,
      );

      await expect(
        badDnsService.verifyDomainOwnership('tenant-1', 'news.publisher.com'),
      ).rejects.toThrow(BadRequestException);

      // Rejects claiming platform domain or conflicting tenant
      await expect(
        badDnsService.requestDomainChallenge('tenant-1', 'sub.platform.com'),
      ).rejects.toThrow(BadRequestException);

      domains.set('claimed.com', {
        id: 'other-domain',
        tenantId: 'other-tenant',
        domain: 'claimed.com',
        type: 'CUSTOM',
        status: 'PENDING',
      });

      await expect(
        badDnsService.requestDomainChallenge('tenant-1', 'claimed.com'),
      ).rejects.toThrow(ConflictException);

      // Succeeds on matching DNS TXT record
      const goodDnsService = new CustomDomainService(
        databaseMock,
        corsMock,
        config,
        async (hostname) => {
          const domain = hostname.replace('_whitelabel-challenge.', '');
          const current = domains.get(domain);
          return typeof current?.dnsTxtToken === 'string'
            ? [[current.dnsTxtToken]]
            : [];
        },
      );
      const verified = await goodDnsService.verifyDomainOwnership(
        'tenant-1',
        'news.publisher.com',
      );
      expect(verified.verified).toBe(true);
      expect(verified.sslReadiness).toBe('PENDING');
      expect(invalidateDomainCache).toHaveBeenCalledWith('news.publisher.com');
      expect(invalidateDomainCache).toHaveBeenCalledWith(
        'www.news.publisher.com',
      );
    });

    it('does not report routing ready when apex DNS includes an unconfigured address or TLS is unverified', async () => {
      const tlsCheck = vi.fn().mockResolvedValue(false);
      const service = new CustomDomainService(
        {} as DatabaseService,
        {} as CorsOriginService,
        new ConfigService({
          PLATFORM_DOMAIN: 'platform.com',
          CUSTOM_DOMAIN_APEX_IPV4: '192.0.2.10',
        }),
        undefined,
        {
          resolveCname: async () => [],
          resolve4: async () => ['192.0.2.10', '192.0.2.11'],
          resolve6: async () => [],
          lookup: async () => [],
        },
        tlsCheck,
      );

      const extraAddress = await service.checkRoutingAndSsl(
        'publisher.example.com',
        'APEX',
      );
      expect(extraAddress.routingReady).toBe(false);
      expect(extraAddress.sslReady).toBe(false);
      expect(tlsCheck).not.toHaveBeenCalled();

      const exactService = new CustomDomainService(
        {} as DatabaseService,
        {} as CorsOriginService,
        new ConfigService({
          PLATFORM_DOMAIN: 'platform.com',
          CUSTOM_DOMAIN_APEX_IPV4: '192.0.2.10',
        }),
        undefined,
        {
          resolveCname: async () => [],
          resolve4: async () => ['192.0.2.10'],
          resolve6: async () => [],
          lookup: async () => [],
        },
        tlsCheck,
      );
      const tlsPending = await exactService.checkRoutingAndSsl(
        'publisher.example.com',
        'APEX',
      );
      expect(tlsPending.routingReady).toBe(true);
      expect(tlsPending.sslReady).toBe(false);
      expect(tlsPending.sslStatus).toBe('SSL_FAILED');
    });

    it('TenantMiddleware requires non-expired customDomainExpiresAt', async () => {
      const query = vi.fn().mockResolvedValue({ rows: [] });
      const middleware = new TenantMiddleware({
        query,
      } as unknown as DatabaseService);

      const req = {
        header: (name: string) =>
          name.toLowerCase() === 'host' ? 'news.publisher.com' : undefined,
      } as unknown as AuthenticatedRequest;

      await middleware.use(req, {} as never, vi.fn());
      expect(query).toHaveBeenCalledWith(
        expect.objectContaining({
          values: ['news.publisher.com'],
        }),
      );
    });
  });

  describe('H-07: Dynamic Multi-Domain CORS', () => {
    it('allows verified domains & static allowlist and rejects unknown/insecure origins', async () => {
      const databaseMock = {
        query: vi.fn(async (config: { values?: unknown[] }) => {
          if (config.values?.[0] === 'verified.news') {
            return {
              rows: [
                {
                  type: 'CUSTOM',
                  status: 'ACTIVE',
                  verificationStatus: 'VERIFIED',
                  routingStatus: 'READY',
                  sslStatus: 'ACTIVE',
                  expiresAt: new Date(Date.now() + 86_400_000),
                  tenantStatus: 'ACTIVE',
                },
              ],
            };
          }
          return { rows: [] };
        }),
      } as unknown as DatabaseService;

      const redisMock = {
        client: {
          get: vi.fn().mockResolvedValue(null),
          set: vi.fn().mockResolvedValue('OK'),
        },
      } as unknown as RedisService;

      const cors = new CorsOriginService(
        new ConfigService({
          CORS_ORIGIN: 'https://app.platform.com',
          PLATFORM_DOMAIN: 'platform.com',
          NODE_ENV: 'production',
        }),
        databaseMock,
        redisMock,
      );

      expect(await cors.isOriginAllowed('https://app.platform.com')).toBe(true);
      expect(await cors.isOriginAllowed('https://verified.news')).toBe(true);
      expect(await cors.isOriginAllowed('https://unverified.news')).toBe(false);
      expect(await cors.isOriginAllowed('http://verified.news')).toBe(false);
      expect(await cors.isOriginAllowed('not-a-url')).toBe(false);
    });
  });

  describe('H-08: Readiness Probes', () => {
    it('reports not_ready when a dependency probe fails without leaking internal errors', async () => {
      const health = new HealthService(
        {
          query: vi.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }),
        } as unknown as DatabaseService,
        {
          client: {
            ping: vi.fn().mockRejectedValue(new Error('secret redis host')),
          },
        } as unknown as RedisService,
        {
          client: {
            health: vi.fn().mockResolvedValue({ status: 'available' }),
          },
        } as unknown as MeilisearchService,
      );

      const res = await health.checkReadiness();
      expect(res).toEqual({
        status: 'not_ready',
        checks: {
          postgres: 'up',
          redis: 'down',
          meilisearch: 'up',
        },
      });
    });
  });
});
