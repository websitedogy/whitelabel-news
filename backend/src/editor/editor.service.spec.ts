import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service.js';
import { EditorService } from './editor.service.js';

function createService(
  queryHandler: (
    text: string,
    values?: unknown[],
  ) => Promise<{
    rows: Array<Record<string, unknown>>;
  }>,
) {
  const tx = {
    query: vi.fn(async (config: { text: string; values?: unknown[] }) =>
      queryHandler(config.text, config.values),
    ),
  };
  const database = {
    withTenantTransaction: vi.fn(
      async (_tenantId: string, callback: (client: typeof tx) => unknown) =>
        callback(tx),
    ),
  };
  return {
    service: new EditorService(database as unknown as DatabaseService),
    query: tx.query,
  };
}

describe('EditorService category hierarchy', () => {
  it('creates a subcategory under a top-level category in the same tenant', async () => {
    const { service, query } = createService(async (text) => {
      if (text.includes('SELECT id, name, "parentId", "regionLevel"')) {
        return {
          rows: [
            {
              id: 'environment',
              name: 'Environment',
              parentId: null,
              regionLevel: 'GENERAL',
            },
          ],
        };
      }
      if (text.includes('WITH RECURSIVE ancestry')) {
        return { rows: [{ depth: 1 }] };
      }
      if (text.includes('SELECT id FROM "ArticleCategory"')) {
        return { rows: [] };
      }
      if (text.includes('SELECT slug FROM "ArticleCategory"')) {
        return { rows: [] };
      }
      if (text.includes('INSERT INTO "ArticleCategory"')) {
        return {
          rows: [
            {
              id: 'greenery',
              name: 'Greenery',
              slug: 'greenery',
              parentId: 'environment',
              createdAt: new Date('2026-12-20T00:00:00Z'),
            },
          ],
        };
      }
      throw new Error(`Unexpected query: ${text}`);
    });

    await expect(
      service.createCategory('tenant-a', {
        name: 'Greenery',
        parentId: 'environment',
      }),
    ).resolves.toMatchObject({
      id: 'greenery',
      name: 'Greenery',
      parentId: 'environment',
      parentName: 'Environment',
    });
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('INSERT INTO "ArticleCategory"'),
        values: expect.arrayContaining([
          'tenant-a',
          'Greenery',
          'greenery',
          'environment',
        ]),
      }),
    );
  });

  it('creates a mandal below a district', async () => {
    const { service } = createService(async (text) => {
      if (text.includes('SELECT id, name, "parentId", "regionLevel"')) {
        return {
          rows: [
            {
              id: 'district',
              name: 'District',
              parentId: null,
              regionLevel: 'DISTRICT',
            },
          ],
        };
      }
      if (text.includes('WITH RECURSIVE ancestry')) {
        return { rows: [{ depth: 1 }] };
      }
      if (text.includes('SELECT id FROM "ArticleCategory"')) {
        return { rows: [] };
      }
      if (text.includes('SELECT slug FROM "ArticleCategory"')) {
        return { rows: [] };
      }
      if (text.includes('INSERT INTO "ArticleCategory"')) {
        return {
          rows: [{ id: 'mandal', name: 'Mandal', slug: 'mandal', parentId: 'district' }],
        };
      }
      throw new Error(`Unexpected query: ${text}`);
    });

    await expect(
      service.createCategory('tenant-a', {
        name: 'Mandal',
        parentId: 'district',
        regionLevel: 'MANDAL',
      }),
    ).resolves.toMatchObject({ name: 'Mandal', parentId: 'district' });
  });

  it('rejects categories deeper than three levels', async () => {
    const { service } = createService(async (text) => {
      if (text.includes('SELECT id, name, "parentId", "regionLevel"')) {
        return {
          rows: [
            {
              id: 'village',
              name: 'Village',
              parentId: 'mandal',
              regionLevel: 'VILLAGE',
            },
          ],
        };
      }
      if (text.includes('WITH RECURSIVE ancestry')) {
        return { rows: [{ depth: 3 }] };
      }
      throw new Error(`Unexpected query: ${text}`);
    });

    await expect(
      service.createCategory('tenant-a', {
        name: 'Nested',
        parentId: 'village',
        regionLevel: 'GENERAL',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects a parent category from another tenant', async () => {
    const { service } = createService(async () => ({ rows: [] }));

    await expect(
      service.createCategory('tenant-a', {
        name: 'Greenery',
        parentId: 'tenant-b-category',
      }),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('EditorService editorial workflow', () => {
  it('moves an article through review, approval, and publication', async () => {
    let status = 'DRAFT';
    const { service, query } = createService(async (text, values) => {
      if (text.includes('SELECT * FROM "Article"')) {
        return { rows: [{ id: 'article-1', status, authorId: 'author-1' }] };
      }
      if (text.includes('UPDATE "Article"')) {
        status = String(values?.[2]);
        return { rows: [{ id: 'article-1', status }] };
      }
      return { rows: [] };
    });

    await expect(
      service.transitionArticleAction('tenant-a', 'editor-1', 'article-1', 'REVIEW'),
    ).resolves.toMatchObject({ status: 'IN_REVIEW' });
    await expect(
      service.transitionArticleAction('tenant-a', 'editor-1', 'article-1', 'APPROVE'),
    ).resolves.toMatchObject({ status: 'APPROVED' });
    await expect(
      service.transitionArticleAction(
        'tenant-a',
        'editor-1',
        'article-1',
        'PUBLISH',
      ),
    ).resolves.toMatchObject({ status: 'PUBLISHED' });
    await expect(
      service.transitionArticleAction(
        'tenant-a',
        'editor-1',
        'article-1',
        'PUBLISH',
      ),
    ).rejects.toThrow('Cannot publish an article in PUBLISHED status.');

    expect(
      query.mock.calls.filter(([config]) =>
        config.text.includes('UPDATE "Article"'),
      ),
    ).toHaveLength(3);
  });
});
