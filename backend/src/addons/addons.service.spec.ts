import type { PoolClient } from 'pg';
import type { AuditService } from '../auth/audit.service.js';
import type { DatabaseService } from '../database/database.service.js';
import { AddonsService } from './addons.service.js';

function createTransaction(
  status: string,
  allowedAddonIds: string[],
  addons: unknown[],
) {
  return {
    query: async ({ text }: { text: string }) => {
      if (text.includes('FROM "TenantSubscription"')) {
        return { rows: [{ allowedAddonIds }] };
      }
      if (text.includes('FROM "PlatformAddon"')) {
        return { rows: [{ id: 'google-analytics', status }] };
      }
      if (text.includes('FROM "TenantWebsiteConfig"')) {
        return { rows: [{ addons }] };
      }
      throw new Error(`Unexpected query: ${text}`);
    },
  } as unknown as PoolClient;
}

describe('AddonsService public filtering', () => {
  const service = new AddonsService(
    {} as DatabaseService,
    {} as AuditService,
  );
  const storedAddon = {
    id: 'google-analytics',
    enabled: true,
    config: { measurementId: 'G-ABC123' },
  };

  it('only exposes addons that are approved, enabled, and included in the plan', async () => {
    await expect(
      service.getPublicAddons(
        createTransaction('APPROVED', ['google-analytics'], [storedAddon]),
        'tenant-a',
      ),
    ).resolves.toEqual([
      {
        id: 'google-analytics',
        config: { measurementId: 'G-ABC123' },
      },
    ]);

    await expect(
      service.getPublicAddons(
        createTransaction('PENDING', ['google-analytics'], [storedAddon]),
        'tenant-a',
      ),
    ).resolves.toEqual([]);

    await expect(
      service.getPublicAddons(
        createTransaction('APPROVED', [], [storedAddon]),
        'tenant-a',
      ),
    ).resolves.toEqual([]);
  });

  it('does not expose invalid saved settings', async () => {
    await expect(
      service.getPublicAddons(
        createTransaction('APPROVED', ['google-analytics'], [
          { ...storedAddon, config: { measurementId: 'invalid', script: 'alert(1)' } },
        ]),
        'tenant-a',
      ),
    ).resolves.toEqual([]);
  });
});
