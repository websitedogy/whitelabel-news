import { BadRequestException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service.js';
import type { AuditService } from '../auth/audit.service.js';
import { HomepageLayoutService } from './homepage-layout.service.js';
import type { UpdateHomepageLayoutDto } from './homepage-layout.dto.js';

describe('HomepageLayoutService theme entitlements', () => {
  it('rejects themes that are not allowed for the tenant plan', async () => {
    const tx = {
      query: vi.fn(async () => ({ rows: [] })),
    };
    const database = {
      query: vi.fn(async () => ({
        rows: [{ allowedThemeIds: ['modern'] }],
      })),
      withTenantTransaction: vi.fn(
        async (_tenantId: string, callback: (client: typeof tx) => unknown) =>
          callback(tx),
      ),
    };
    const service = new HomepageLayoutService(
      database as unknown as DatabaseService,
      {} as AuditService,
    );
    const dto = {
      themeId: 'magazine',
      locale: 'te-IN',
      breakingStories: [],
      widgets: [
        { type: 'featured-story', enabled: true },
        { type: 'latest-stories', enabled: true },
        { type: 'headline-ticker', enabled: true },
        { type: 'category-feed', enabled: false },
        { type: 'newsroom-note', enabled: false },
      ],
      canvas: { rows: [], customCss: '' },
    } as UpdateHomepageLayoutDto;

    await expect(
      service.saveDraft('tenant-a', 'admin-a', dto),
    ).rejects.toThrow(BadRequestException);
  });
});
