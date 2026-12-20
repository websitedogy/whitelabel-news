import { BadRequestException } from '@nestjs/common';
import type { AuditService } from '../auth/audit.service.js';
import type { DatabaseService } from '../database/database.service.js';
import { WebsiteConfigService } from './website-config.service.js';

const canvas = (count: number) => ({
  rows: [
    {
      id: 'row-1',
      columns: [
        {
          id: 'column-1',
          width: 100,
          widgets: [
            {
              id: 'widget-1',
              type: 'latest-stories',
              version: 1,
              settings: { count },
            },
          ],
        },
      ],
    },
  ],
  customCss: '',
});

function createService(initialPages: Record<string, unknown>[] = []) {
  let pages = initialPages;
  const revisionWrites: unknown[][] = [];
  const tx = {
    query: vi.fn(async (query: { text: string; values?: unknown[] }) => {
      if (query.text.includes('SELECT p."pageBuilderLevel"')) {
        return { rows: [{ pageBuilderLevel: 'ADVANCED' }] };
      }
      if (query.text.includes('SELECT pages FROM "TenantWebsiteConfig"')) {
        return { rows: [{ pages }] };
      }
      if (query.text.includes('INSERT INTO "TenantWebsiteConfig"')) {
        if (query.values?.length === 1) return { rows: [] };
        pages = JSON.parse(String(query.values?.[1])) as Record<
          string,
          unknown
        >[];
        return { rows: [] };
      }
      if (query.text.includes('INSERT INTO "TenantWebsitePageRevision"')) {
        revisionWrites.push(query.values ?? []);
        return { rows: [] };
      }
      return { rows: [] };
    }),
  };
  const database = {
    withTenantTransaction: vi.fn(
      async (_tenantId: string, callback: (client: typeof tx) => unknown) =>
        callback(tx),
    ),
  };
  const auditService = {
    recordTenantEvent: vi.fn(),
  };
  return {
    service: new WebsiteConfigService(
      database as unknown as DatabaseService,
      auditService as unknown as AuditService,
    ),
    database,
    tx,
    auditService,
    getPages: () => pages,
    revisionWrites,
  };
}

describe('WebsiteConfigService visual pages', () => {
  it('saves only a sanitized draft and preserves the published canvas', async () => {
    const publishedCanvas = canvas(4);
    const harness = createService([
      {
        id: 'homepage-home',
        targetType: 'homepage',
        targetId: 'home',
        status: 'PUBLISHED',
        publishedCanvas,
      },
    ]);

    await harness.service.saveVisualDraft(
      'tenant-a',
      'admin-a',
      'homepage',
      'home',
      'Homepage',
      canvas(25),
    );

    const page = harness.getPages()[0];
    expect(page.status).toBe('PUBLISHED');
    expect(page.draftCanvas).toMatchObject({
      rows: [{ columns: [{ widgets: [{ settings: { count: 20 } }] }] }],
    });
    expect(page.publishedCanvas).toEqual(publishedCanvas);
    expect(harness.revisionWrites).toHaveLength(0);
  });

  it('publishes the sanitized canvas and records it as a revision atomically', async () => {
    const harness = createService();

    const result = await harness.service.publishVisualDraft(
      'tenant-a',
      'admin-a',
      'homepage',
      'home',
      'Homepage',
      canvas(25),
    );

    expect(result.publishedCanvas).toMatchObject({
      rows: [{ columns: [{ widgets: [{ settings: { count: 20 } }] }] }],
    });
    expect(harness.getPages()[0]).toMatchObject({
      status: 'PUBLISHED',
      draftCanvas: result.publishedCanvas,
      publishedCanvas: result.publishedCanvas,
    });
    expect(harness.revisionWrites).toHaveLength(1);
    expect(harness.revisionWrites[0]?.[4]).toBe(
      JSON.stringify(result.publishedCanvas),
    );
    expect(harness.auditService.recordTenantEvent).toHaveBeenCalledOnce();
  });

  it('rejects visual canvas updates through the generic website-config route', async () => {
    const harness = createService();

    await expect(
      harness.service.updateConfig('tenant-a', 'admin-a', {
        pages: [
          {
            id: 'homepage-home',
            targetType: 'homepage',
            targetId: 'home',
            publishedCanvas: canvas(1),
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(
      harness.tx.query.mock.calls.some(([query]) =>
        query.text.includes('INSERT INTO "TenantWebsiteConfig"'),
      ),
    ).toBe(false);
  });

  it('blocks non-homepage visual pages on the basic builder tier', async () => {
    const harness = createService();
    harness.tx.query.mockImplementation(async (query) => {
      if (query.text.includes('SELECT p."pageBuilderLevel"')) {
        return { rows: [{ pageBuilderLevel: 'BASIC' }] };
      }
      return { rows: [] };
    });

    await expect(
      harness.service.saveVisualDraft(
        'tenant-a',
        'admin-a',
        'article',
        'article-1',
        'Article',
        canvas(1),
      ),
    ).rejects.toThrow('Advanced page builder');
  });
});
