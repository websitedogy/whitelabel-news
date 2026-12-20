import type { AddonsService } from '../addons/addons.service.js';
import type { DatabaseService } from '../database/database.service.js';
import { PublicSiteService } from './public-site.service.js';

describe('PublicSiteService SEO resources', () => {
  it('uses the verified primary domain and returns published tenant articles', async () => {
    const articles = [
      {
        slug: 'local-news',
        title: 'Local News',
        summary: 'A local report',
        imageUrl: 'https://cdn.example.com/story.jpg',
        language: 'en',
        noIndex: false,
        publishedAt: new Date('2026-12-20T10:00:00.000Z'),
        updatedAt: new Date('2026-12-20T10:00:00.000Z'),
      },
    ];
    const queryCalls: Array<{ text: string; values?: unknown[] }> = [];
    const tx = {
      query: vi.fn(async (query: { text: string; values?: unknown[] }) => {
        queryCalls.push(query);
        if (query.text.includes('FROM "Tenant"')) {
          return {
            rows: [{
              id: 'tenant-a',
              name: 'Daily News',
              organizationName: null,
              logoUrl: null,
              status: 'ACTIVE',
            }],
          };
        }
        if (query.text.includes('FROM "TenantDomain"')) {
          return { rows: [{ domain: 'daily.example' }] };
        }
        if (query.text.includes('FROM "TenantHomepageConfig"')) {
          return { rows: [] };
        }
        if (query.text.includes('FROM "TenantWebsiteConfig"')) {
          return { rows: [{ seo: { newsSitemapEnabled: true } }] };
        }
        if (query.text.includes('FROM "Article"')) {
          return { rows: articles };
        }
        return { rows: [] };
      }),
    };
    const service = new PublicSiteService(
      {
        withTenantTransaction: async (
          _tenantId: string,
          callback: (client: typeof tx) => unknown,
        ) => callback(tx),
      } as unknown as DatabaseService,
      { getPublicAddons: async () => [] } as unknown as AddonsService,
    );

    await expect(
      service.getSeoResources('tenant-a', 'alias.example'),
    ).resolves.toMatchObject({
      tenant: {
        name: 'Daily News',
        canonicalBaseUrl: 'https://daily.example',
        locale: 'te-IN',
      },
      seo: {
        newsSitemapEnabled: true,
        newsPublicationName: '',
      },
      articles,
    });
    const articleQuery = queryCalls.find((query) =>
      query.text.includes('FROM "Article"'),
    );
    expect(articleQuery?.text).toContain("status = 'PUBLISHED'");
    expect(articleQuery?.values).toEqual(['tenant-a']);
  });
});
