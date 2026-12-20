import { ForbiddenException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import {
  assertCanCreateArticle,
  assertCanInviteEditor,
} from './subscription-limits.js';

describe('subscription limit enforcement', () => {
  it('rejects article creation once the effective article limit is reached', async () => {
    const tx = {
      query: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [{ effectiveMaxEditors: 5, effectiveMaxArticles: 2 }],
        })
        .mockResolvedValueOnce({ rows: [{ count: 2 }] }),
    };

    await expect(
      assertCanCreateArticle(tx as unknown as PoolClient, 'tenant-a'),
    ).rejects.toThrow('article limit');
    expect(tx.query).toHaveBeenCalledTimes(2);
  });

  it('rejects new editor seats at the effective editor limit', async () => {
    const tx = {
      query: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [{ effectiveMaxEditors: 2, effectiveMaxArticles: null }],
        })
        .mockResolvedValueOnce({ rows: [{ count: 2 }] }),
    };

    await expect(
      assertCanInviteEditor(tx as unknown as PoolClient, 'tenant-a'),
    ).rejects.toThrow('editor limit');
    expect(tx.query.mock.calls[1]?.[0].text).toContain('UNION');
  });

  it('rejects writes without an active subscription or unexpired grace period', async () => {
    const tx = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
    };

    await expect(
      assertCanCreateArticle(tx as unknown as PoolClient, 'tenant-a'),
    ).rejects.toThrow(ForbiddenException);
    expect(tx.query).toHaveBeenCalledOnce();
  });
});
