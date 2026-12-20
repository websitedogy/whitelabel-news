import { NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service.js';
import { PublicSiteService } from './public-site.service.js';

describe('PublicSiteService', () => {
  it('returns only published headlines from the resolved tenant transaction', async () => {
    const articles = [
      {
        id: 'article-1',
        slug: 'daily-brief',
        title: 'Daily Brief',
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    ];
    const queryCalls: Array<{ text: string; values?: unknown[] }> = [];
    const tx = {
      query: vi.fn(async (config: { text: string; values?: unknown[] }) => {
        queryCalls.push(config);
        if (config.text.includes('FROM "Tenant"')) {
          return {
            rows: [
              {
                id: 'tenant-a',
                name: 'Daily News',
                organizationName: null,
                logoUrl: null,
                status: 'ACTIVE',
              },
            ],
          };
        }
        if (config.text.includes('FROM "TenantHomepageConfig"')) {
          return { rows: [] };
        }
        return { rows: articles };
      }),
    };
    const withTenantTransaction = vi.fn(
      async (_tenantId: string, callback: (client: typeof tx) => unknown) =>
        callback(tx),
    );
    const service = new PublicSiteService({
      withTenantTransaction,
    } as unknown as DatabaseService);

    await expect(service.getHomepage('tenant-a')).resolves.toEqual({
      tenant: {
        name: 'Daily News',
        organizationName: null,
        logoUrl: null,
        themeId: 'modern',
        locale: 'te-IN',
      },
      homepageLayout: {
        themeId: 'modern',
        locale: 'te-IN',
        breakingStories: [],
        canvas: {
          rows: [],
          customCss: '',
        },
        publishedCanvas: {
          rows: [],
          customCss: '',
        },
        widgets: [
          { type: 'headline-ticker', enabled: true },
          { type: 'featured-story', enabled: true },
          { type: 'latest-stories', enabled: true },
          { type: 'category-feed', enabled: false },
          { type: 'newsroom-note', enabled: false },
        ],
      },
      articles,
    });
    expect(withTenantTransaction).toHaveBeenCalledWith(
      'tenant-a',
      expect.any(Function),
    );
    expect(queryCalls[2]?.text).toContain("status = 'PUBLISHED'");
    expect(queryCalls[2]?.values).toEqual(['tenant-a']);
  });

  it('does not expose content for an inactive tenant', async () => {
    const tx = {
      query: vi.fn(async (config: { text: string }) => {
        if (config.text.includes('FROM "Tenant"')) {
          return {
            rows: [
              {
                id: 'tenant-a',
                status: 'SUSPENDED',
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };
    const service = new PublicSiteService({
      withTenantTransaction: async (
        _tenantId: string,
        callback: (client: typeof tx) => unknown,
      ) => callback(tx),
    } as unknown as DatabaseService);

    await expect(service.getHomepage('tenant-a')).rejects.toThrow(
      NotFoundException,
    );
    expect(tx.query).toHaveBeenCalledTimes(1);
  });
});
