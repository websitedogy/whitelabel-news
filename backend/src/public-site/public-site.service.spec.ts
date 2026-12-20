import { NotFoundException } from '@nestjs/common';
import type { AddonsService } from '../addons/addons.service.js';
import type { DatabaseService } from '../database/database.service.js';
import { PublicSiteService } from './public-site.service.js';

describe('PublicSiteService', () => {
  const addonsService = {
    getPublicAddons: async () => [],
  } as unknown as AddonsService;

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
        if (config.text.includes('FROM "TenantDomain"')) {
          return { rows: [{ domain: 'canonical.example' }] };
        }
        if (config.text.includes('FROM "TenantWebsiteConfig"')) {
          return {
            rows: [
              {
                seo: {},
                menus: [],
                pages: [],
                ads: [],
                addons: [],
                updatedAt: null,
              },
            ],
          };
        }
        if (config.text.includes('FROM "TenantSubscription"')) {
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
    } as unknown as DatabaseService, addonsService);

    await expect(service.getHomepage('tenant-a', 'alias.example')).resolves.toEqual({
      tenant: {
        name: 'Daily News',
        organizationName: null,
        logoUrl: null,
        canonicalBaseUrl: 'https://canonical.example',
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
      websiteConfig: {
        seo: {
          title: '',
          description: '',
          socialImageUrl: '',
          robots: 'index,follow',
          sitemapEnabled: true,
          twitterHandle: '',
          newsSitemapEnabled: false,
          newsPublicationName: '',
        },
        menus: [],
        pages: [],
        ads: [],
        addons: [],
        updatedAt: null,
      },
      articles,
    });
    expect(withTenantTransaction).toHaveBeenCalledWith(
      'tenant-a',
      expect.any(Function),
    );
    const articlesQuery = queryCalls.find((query) =>
      query.text.includes("status = 'PUBLISHED'"),
    );
    expect(articlesQuery?.values).toEqual(['tenant-a']);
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
    } as unknown as DatabaseService, addonsService);

    await expect(service.getHomepage('tenant-a')).rejects.toThrow(
      NotFoundException,
    );
    expect(tx.query).toHaveBeenCalledTimes(1);
  });

  it('records events only for currently enabled, entitled ad slots', async () => {
    const tx = {
      query: vi.fn(async (config: { text: string }) => {
        if (config.text.includes('FROM "Tenant"')) {
          return {
            rows: [
              {
                id: 'tenant-a',
                name: 'Daily News',
                status: 'ACTIVE',
              },
            ],
          };
        }
        if (config.text.includes('FROM "TenantWebsiteConfig"')) {
          return {
            rows: [
              {
                ads: [
                  {
                    id: 'header-ad',
                    name: 'Sponsor',
                    placement: 'header',
                    imageUrl: 'https://cdn.example.com/ad.png',
                    linkUrl: 'https://sponsor.example.com',
                    enabled: true,
                  },
                ],
              },
            ],
          };
        }
        if (config.text.includes('FROM "TenantSubscription"')) {
          return {
            rows: [{ planPlacements: ['header'], tenantPlacements: null }],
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
    } as unknown as DatabaseService, addonsService);

    await expect(
      service.trackAdEvent('tenant-a', 'header-ad', 'CLICK'),
    ).resolves.toEqual({ recorded: true });
    expect(
      tx.query.mock.calls.some(([query]) =>
        query.text.includes('INSERT INTO "TenantAdEvent"'),
      ),
    ).toBe(true);
  });

  it('rejects event submissions for placements outside the effective allowance', async () => {
    const tx = {
      query: vi.fn(async (config: { text: string }) => {
        if (config.text.includes('FROM "Tenant"')) {
          return { rows: [{ id: 'tenant-a', status: 'ACTIVE' }] };
        }
        if (config.text.includes('FROM "TenantWebsiteConfig"')) {
          return {
            rows: [
              {
                ads: [
                  {
                    id: 'sidebar-ad',
                    name: 'Sponsor',
                    placement: 'sidebar',
                    imageUrl: 'https://cdn.example.com/ad.png',
                    linkUrl: 'https://sponsor.example.com',
                    enabled: true,
                  },
                ],
              },
            ],
          };
        }
        if (config.text.includes('FROM "TenantSubscription"')) {
          return { rows: [{ planPlacements: [], tenantPlacements: null }] };
        }
        return { rows: [] };
      }),
    };
    const service = new PublicSiteService({
      withTenantTransaction: async (
        _tenantId: string,
        callback: (client: typeof tx) => unknown,
      ) => callback(tx),
    } as unknown as DatabaseService, addonsService);

    await expect(
      service.trackAdEvent('tenant-a', 'sidebar-ad', 'IMPRESSION'),
    ).rejects.toThrow(NotFoundException);
    expect(
      tx.query.mock.calls.some(([query]) =>
        query.text.includes('INSERT INTO "TenantAdEvent"'),
      ),
    ).toBe(false);
  });
});
