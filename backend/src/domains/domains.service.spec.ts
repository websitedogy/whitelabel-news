import { BadRequestException } from '@nestjs/common';
import { AuditService } from '../auth/audit.service.js';
import { CorsOriginService } from '../auth/cors-origin.service.js';
import { CustomDomainService } from '../auth/custom-domain.service.js';
import type { DatabaseService } from '../database/database.service.js';
import { DomainManagementService } from './domains.service.js';

describe('DomainManagementService', () => {
  it('keeps a requested primary domain pending when routing is not ready', async () => {
    const expiresAt = new Date(Date.now() + 86_400_000);
    const updatedAt = new Date('2026-01-01T00:00:00.000Z');
    const domainUpdates: unknown[][] = [];
    const tenantUpdates: unknown[][] = [];

    const recordRow = {
      id: 'domain-1',
      tenantId: 'tenant-1',
      domain: 'news.example.com',
      type: 'CUSTOM',
      status: 'PENDING',
      isPrimary: false,
      isPrimaryOnActivation: true,
      verificationStatus: 'VERIFIED',
      routingMethod: 'CNAME',
      routingStatus: 'PENDING',
      sslStatus: 'PENDING',
      verifiedAt: new Date(),
      expiresAt,
      updatedAt,
      tenant: { status: 'PENDING_ONBOARDING' },
    };

    const tx = {
      query: vi.fn(
        async (config: { text: string; values?: unknown[] } | string) => {
          const text = typeof config === 'string' ? config : config.text;
          const values =
            typeof config === 'string' ? [] : (config.values ?? []);
          if (text.includes('SELECT d.*')) {
            return { rows: [recordRow], rowCount: 1 };
          }
          if (text.startsWith('UPDATE "TenantDomain"')) {
            domainUpdates.push(values);
            return {
              rows: [
                {
                  ...recordRow,
                  status: values[1],
                  isPrimary: values[2],
                  isPrimaryOnActivation: values[3],
                },
              ],
              rowCount: 1,
            };
          }
          if (text.startsWith('UPDATE "Tenant"')) {
            tenantUpdates.push(values);
            return { rows: [], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
      ),
    };

    const database = {
      withPlatformAdminTransaction: async (
        _actorUserId: string,
        callback: (client: typeof tx) => Promise<unknown>,
      ) => callback(tx),
    } as unknown as DatabaseService;

    const customDomains = {
      checkRoutingAndSsl: vi.fn().mockResolvedValue({
        routingReady: false,
        routingMessage: 'DNS routing is not ready.',
        sslReady: false,
        sslStatus: 'PENDING',
        sslMessage: 'TLS is pending routing.',
      }),
    } as unknown as CustomDomainService;

    const service = new DomainManagementService(
      database,
      customDomains,
      { invalidateDomainCache: vi.fn() } as unknown as CorsOriginService,
      { recordPlatformEvent: vi.fn() } as unknown as AuditService,
    );

    await service.checkDomainReadiness('admin-1', 'domain-1');

    expect(domainUpdates).toHaveLength(1);
    expect(domainUpdates[0]?.slice(1, 4)).toEqual(['PENDING', false, true]);
    expect(tenantUpdates).toHaveLength(0);
  });

  it('does not activate a domain without verified ownership and routing readiness', async () => {
    const domainUpdates: unknown[][] = [];
    const tx = {
      query: vi.fn(async (config: { text: string } | string) => {
        const text = typeof config === 'string' ? config : config.text;
        if (text.includes('SELECT * FROM "TenantDomain" WHERE id = $1')) {
          return {
            rows: [
              {
                id: 'domain-1',
                tenantId: 'tenant-1',
                type: 'CUSTOM',
                status: 'PENDING',
                verificationStatus: 'PENDING_DNS',
                routingStatus: 'PENDING',
                sslStatus: 'PENDING',
              },
            ],
            rowCount: 1,
          };
        }
        if (text.startsWith('UPDATE "TenantDomain"')) {
          domainUpdates.push([]);
        }
        return { rows: [], rowCount: 0 };
      }),
    };

    const database = {
      withPlatformAdminTransaction: async (
        _actorUserId: string,
        callback: (client: typeof tx) => Promise<unknown>,
      ) => callback(tx),
    } as unknown as DatabaseService;

    const service = new DomainManagementService(
      database,
      {} as CustomDomainService,
      {} as CorsOriginService,
      { recordPlatformEvent: vi.fn() } as unknown as AuditService,
    );

    await expect(
      service.updateDomainStatus('admin-1', 'domain-1', 'ACTIVE'),
    ).rejects.toThrow(BadRequestException);
    expect(domainUpdates).toHaveLength(0);
  });
});
