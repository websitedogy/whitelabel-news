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
      if (text.includes('SELECT id, name, "parentId"')) {
        return {
          rows: [{ id: 'environment', name: 'Environment', parentId: null }],
        };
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

  it('rejects subcategories deeper than one level', async () => {
    const { service, query } = createService(async () => ({
      rows: [{ id: 'districts', name: 'Districts', parentId: 'state' }],
    }));

    await expect(
      service.createCategory('tenant-a', {
        name: 'North Districts',
        parentId: 'districts',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(query).toHaveBeenCalledTimes(1);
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
