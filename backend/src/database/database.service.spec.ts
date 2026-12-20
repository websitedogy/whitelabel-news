import { ForbiddenException } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { vi } from 'vitest';
import { DatabaseService } from './database.service.js';

function createDatabaseService(
  query = vi.fn().mockResolvedValue({ rows: [] }),
) {
  const release = vi.fn();
  const connect = vi.fn();
  const client = {
    query,
    release,
  } as unknown as PoolClient;
  const pool = {
    connect: connect.mockResolvedValue(client),
    end: vi.fn().mockResolvedValue(undefined),
    query: vi.fn(),
  } as unknown as Pool;

  return {
    service: new DatabaseService(pool),
    query,
    release,
    connect,
  };
}

describe('DatabaseService', () => {
  it('sets tenant context locally and commits a tenant transaction', async () => {
    const { service, query, release } = createDatabaseService();

    await expect(
      service.withTenantTransaction('tenant_123', async () => 'done'),
    ).resolves.toBe('done');

    expect(query).toHaveBeenNthCalledWith(1, 'BEGIN');
    expect(query).toHaveBeenNthCalledWith(2, {
      text: "SELECT set_config('app.current_tenant_id', $1, true)",
      values: ['tenant_123'],
    });
    expect(query).toHaveBeenNthCalledWith(3, 'COMMIT');
    expect(release).toHaveBeenCalledOnce();
  });

  it('rejects invalid tenant context before acquiring a connection', async () => {
    const { service, connect } = createDatabaseService();

    await expect(
      service.withTenantTransaction('tenant_123; DROP TABLE "User"', async () =>
        Promise.resolve(),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(connect).not.toHaveBeenCalled();
  });

  it('sets only transaction-local user discovery context', async () => {
    const { service, query } = createDatabaseService();

    await service.withUserDiscoveryTransaction(
      'user_123',
      ' Admin@Example.com ',
      async () => 'done',
    );

    expect(query).toHaveBeenNthCalledWith(2, {
      text: `SELECT
          set_config('app.current_tenant_id', '', true),
          set_config('app.platform_role', '', true),
          set_config('app.current_user_id', $1, true),
          set_config('app.current_user_email', $2, true)`,
      values: ['user_123', 'admin@example.com'],
    });
  });

  it('requires an active platform super-admin before setting platform context', async () => {
    const query = vi.fn().mockImplementation((statement: unknown) => {
      if (
        typeof statement === 'object' &&
        statement !== null &&
        'text' in statement &&
        statement.text ===
          'SELECT "platformRole", status, "deletedAt"\n          FROM "User"\n          WHERE id = $1'
      ) {
        return Promise.resolve({
          rows: [
            {
              platformRole: 'PLATFORM_SUPER_ADMIN',
              status: 'ACTIVE',
              deletedAt: null,
            },
          ],
        });
      }
      return Promise.resolve({ rows: [] });
    });
    const { service, query: querySpy } = createDatabaseService(query);

    await service.withPlatformAdminTransaction('user_123', async () => 'done');

    expect(querySpy).toHaveBeenNthCalledWith(3, {
      text: "SELECT set_config('app.platform_role', 'PLATFORM_SUPER_ADMIN', true)",
    });
    expect(querySpy).toHaveBeenLastCalledWith('COMMIT');
  });

  it('rolls back when a platform actor is not authorized', async () => {
    const { service, query, release } = createDatabaseService();

    await expect(
      service.withPlatformAdminTransaction('user_123', async () =>
        Promise.resolve(),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalledOnce();
  });

  it('rolls back and rethrows callback failures', async () => {
    const { service, query, release } = createDatabaseService();
    const failure = new Error('transaction failed');

    await expect(
      service.withTenantTransaction('tenant_123', async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalledOnce();
  });
});
