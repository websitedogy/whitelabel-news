import { BadRequestException } from '@nestjs/common';
import type { AuditService } from '../auth/audit.service.js';
import type { DatabaseService } from '../database/database.service.js';
import { DEFAULT_HOMEPAGE_LAYOUT } from '../homepage-layout/homepage-layout.config.js';
import { UpdateHomepageLayoutDto } from './homepage-layout.dto.js';
import { HomepageLayoutService } from './homepage-layout.service.js';

describe('HomepageLayoutService', () => {
  it('returns the default layout when a tenant has not saved one', async () => {
    const tx = {
      query: vi.fn(async () => ({ rows: [] })),
    };
    const database = {
      withTenantTransaction: vi.fn(
        async (_tenantId: string, callback: (client: typeof tx) => unknown) =>
          callback(tx),
      ),
    };
    const service = new HomepageLayoutService(
      database as unknown as DatabaseService,
      {} as AuditService,
    );

    await expect(service.getLayout('tenant-a')).resolves.toEqual({
      ...DEFAULT_HOMEPAGE_LAYOUT,
      widgets: DEFAULT_HOMEPAGE_LAYOUT.widgets.map((widget) => ({ ...widget })),
      availableThemeIds: ['modern'],
      updatedAt: null,
    });
    expect(database.withTenantTransaction).toHaveBeenCalledWith(
      'tenant-a',
      expect.any(Function),
    );
  });

  it('saves a tenant layout and records an audit event in the same transaction', async () => {
    const saved = {
      themeId: 'classic',
      locale: 'te-IN',
      breakingStories: ['Live: City council meeting begins'],
      canvasLayout: { rows: [], customCss: '' },
      publishedCanvasLayout: { rows: [], customCss: '' },
      widgets: [
        { type: 'headline-ticker', enabled: true },
        { type: 'latest-stories', enabled: true },
        { type: 'featured-story', enabled: true },
        { type: 'category-feed', enabled: false },
        { type: 'newsroom-note', enabled: false },
      ],
      updatedAt: new Date('2026-12-10T00:00:00.000Z'),
    };
    const tx = {
      query: vi.fn(async () => ({ rows: [saved] })),
    };
    const database = {
      withTenantTransaction: vi.fn(
        async (_tenantId: string, callback: (client: typeof tx) => unknown) =>
          callback(tx),
      ),
    };
    const recordTenantEvent = vi.fn();
    const service = new HomepageLayoutService(
      database as unknown as DatabaseService,
      { recordTenantEvent } as unknown as AuditService,
    );
    const dto = {
      themeId: 'classic',
      locale: 'te-IN',
      breakingStories: saved.breakingStories,
      widgets: saved.widgets,
    } as UpdateHomepageLayoutDto;

    await expect(
      service.updateLayout('tenant-a', 'admin-a', dto),
    ).resolves.toEqual({
      themeId: saved.themeId,
      locale: saved.locale,
      breakingStories: saved.breakingStories,
      canvas: saved.canvasLayout,
      publishedCanvas: saved.publishedCanvasLayout,
      widgets: saved.widgets,
      updatedAt: saved.updatedAt,
    });
    expect(tx.query).toHaveBeenCalledWith(
      expect.objectContaining({
        values: [
          'tenant-a',
          'classic',
          'te-IN',
          JSON.stringify(saved.widgets),
          JSON.stringify(saved.breakingStories),
          JSON.stringify(saved.canvasLayout),
          JSON.stringify(saved.publishedCanvasLayout),
          'admin-a',
        ],
      }),
    );
    expect(recordTenantEvent).toHaveBeenCalledWith(
      'tenant-a',
      expect.objectContaining({
        action: 'TENANT_HOMEPAGE_LAYOUT_UPDATED',
        actorUserId: 'admin-a',
      }),
      tx,
    );
  });

  it('saveDraft preserves the currently published canvas', async () => {
    const publishedCanvas = {
      rows: [
        {
          id: 'published-row',
          columns: [
            { id: 'published-column', width: 100, widgets: [] },
          ],
        },
      ],
      customCss: '',
    };
    const draftCanvas = {
      rows: [
        {
          id: 'draft-row',
          columns: [
            { id: 'draft-column', width: 100, widgets: [] },
          ],
        },
      ],
      customCss: '',
    };
    const tx = {
      query: vi.fn(async (config: { text: string; values?: unknown[] }) => {
        if (config.text.includes('FROM "TenantHomepageConfig"')) {
          return { rows: [{ publishedCanvasLayout: publishedCanvas }] };
        }
        return {
          rows: [
            {
              themeId: 'modern',
              locale: 'te-IN',
              widgets: [
                { type: 'featured-story', enabled: true },
                { type: 'latest-stories', enabled: true },
                { type: 'headline-ticker', enabled: true },
                { type: 'category-feed', enabled: false },
                { type: 'newsroom-note', enabled: false },
              ],
              breakingStories: [],
              canvasLayout: draftCanvas,
              publishedCanvasLayout: publishedCanvas,
              updatedAt: new Date('2026-12-20T00:00:00.000Z'),
            },
          ],
        };
      }),
    };
    const service = new HomepageLayoutService(
      {
        withTenantTransaction: vi.fn(
          async (_tenantId: string, callback: (client: typeof tx) => unknown) =>
            callback(tx),
        ),
      } as unknown as DatabaseService,
      { recordTenantEvent: vi.fn() } as unknown as AuditService,
    );
    const dto = {
      themeId: 'modern',
      locale: 'te-IN',
      breakingStories: [],
      canvas: draftCanvas,
      widgets: [
        { type: 'featured-story', enabled: true },
        { type: 'latest-stories', enabled: true },
        { type: 'headline-ticker', enabled: true },
        { type: 'category-feed', enabled: false },
        { type: 'newsroom-note', enabled: false },
      ],
    } as UpdateHomepageLayoutDto;

    const result = await service.saveDraft('tenant-a', 'admin-a', dto);

    expect(result.canvas).toEqual(draftCanvas);
    expect(result.publishedCanvas).toEqual(publishedCanvas);
  });

  it('rejects a layout without any story widget enabled', async () => {
    const withTenantTransaction = vi.fn();
    const service = new HomepageLayoutService(
      { withTenantTransaction } as unknown as DatabaseService,
      {} as AuditService,
    );
    const dto = {
      themeId: 'modern',
      locale: 'te-IN',
      breakingStories: [],
      widgets: [
        { type: 'headline-ticker', enabled: false },
        { type: 'featured-story', enabled: false },
        { type: 'latest-stories', enabled: false },
        { type: 'category-feed', enabled: false },
        { type: 'newsroom-note', enabled: true },
      ],
    } as UpdateHomepageLayoutDto;

    await expect(
      service.updateLayout('tenant-a', 'admin-a', dto),
    ).rejects.toThrow(BadRequestException);
    expect(withTenantTransaction).not.toHaveBeenCalled();
  });
});
