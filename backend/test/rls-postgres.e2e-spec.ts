import { Pool } from 'pg';
import { DatabaseService } from '../src/database/database.service.js';

describe('PostgreSQL RLS Live Verification (e2e)', () => {
  let database: DatabaseService;
  let appPool: Pool;

  const databaseUrl = process.env.DATABASE_URL;

  beforeAll(async () => {
    if (!databaseUrl) {
      throw new Error(
        'DATABASE_URL must be configured for PostgreSQL RLS E2E tests.',
      );
    }
    appPool = new Pool({ connectionString: databaseUrl, max: 1 });
    database = new DatabaseService(appPool);
  });

  afterAll(async () => {
    await appPool.end();
  });

  it('verifies restricted non-superuser role, FORCE RLS, cross-tenant SELECT/UPDATE/INSERT prevention, missing context, and pool reuse isolation', async () => {
    // 1. Confirm connection uses restricted role (not superuser, not bypassrls)
    const roleCheck = await appPool.query<{
      current_user: string;
      rolsuper: boolean;
      rolbypassrls: boolean;
    }>(
      `SELECT current_user, r.rolsuper, r.rolbypassrls
       FROM pg_roles r
       WHERE r.rolname = current_user`,
    );
    expect(roleCheck.rows[0]?.current_user).toBe('whitelabel_app');
    expect(roleCheck.rows[0]?.rolsuper).toBe(false);
    expect(roleCheck.rows[0]?.rolbypassrls).toBe(false);

    // 2. Confirm RLS and FORCE RLS are enabled on Article and TenantMembership
    const rlsMeta = await appPool.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      `SELECT relname, relrowsecurity, relforcerowsecurity
       FROM pg_class
       WHERE relname IN ('Article', 'TenantMembership')
       ORDER BY relname`,
    );
    expect(rlsMeta.rows).toEqual([
      { relname: 'Article', relrowsecurity: true, relforcerowsecurity: true },
      {
        relname: 'TenantMembership',
        relrowsecurity: true,
        relforcerowsecurity: true,
      },
    ]);

    const suffix = Date.now().toString();
    const tenantAId = `rls-a-${suffix}`.slice(0, 64);
    const tenantBId = `rls-b-${suffix}`.slice(0, 64);
    await appPool.query(
      `INSERT INTO "Tenant" ("id", "slug", "name", "updatedAt")
       VALUES ($1, $2, 'RLS Tenant A', NOW()), ($3, $4, 'RLS Tenant B', NOW())`,
      [tenantAId, `rls-a-${suffix}`, tenantBId, `rls-b-${suffix}`],
    );

    try {
      await database.withTenantTransaction(tenantAId, async (tx) => {
        await tx.query(
          `INSERT INTO "Article" ("id", "tenantId", "slug", "title", "updatedAt")
           VALUES ($1, $2, 'a-1', 'Tenant A Article', NOW())`,
          [`article-a-${suffix}`, tenantAId],
        );
      });

      await database.withTenantTransaction(tenantBId, async (tx) => {
        await tx.query(
          `INSERT INTO "Article" ("id", "tenantId", "slug", "title", "updatedAt")
           VALUES ($1, $2, 'b-1', 'Tenant B Article', NOW())`,
          [`article-b-${suffix}`, tenantBId],
        );
      });

      // 3. Missing tenant context prevents SELECT and INSERT
      const unscopedSelect = await appPool.query(
        `SELECT "tenantId" FROM "Article" WHERE "tenantId" = ANY($1::text[])`,
        [[tenantAId, tenantBId]],
      );
      expect(unscopedSelect.rows).toHaveLength(0);

      await expect(
        appPool.query(
          `INSERT INTO "Article" ("id", "tenantId", "slug", "title", "status", "updatedAt")
           VALUES ($1, $2, $3, $4, 'DRAFT', NOW())`,
          [
            `unscoped-${suffix}`,
            tenantAId,
            `unscoped-${suffix}`,
            'Should Fail',
          ],
        ),
      ).rejects.toThrow(/row-level security policy/i);

      // 4. Tenant A & Tenant B isolation
      const tenantARows = await database.withTenantTransaction(
        tenantAId,
        async (tx) => (await tx.query<{ tenantId: string }>(
          `SELECT "tenantId" FROM "Article"`,
        )).rows,
      );
      expect(tenantARows.map((r) => r.tenantId)).toEqual([tenantAId]);

      const tenantBRows = await database.withTenantTransaction(
        tenantBId,
        async (tx) => (await tx.query<{ tenantId: string }>(
          `SELECT "tenantId" FROM "Article"`,
        )).rows,
      );
      expect(tenantBRows.map((r) => r.tenantId)).toEqual([tenantBId]);

      // 5. Cross-tenant SELECT, UPDATE, and INSERT prevention at raw PostgreSQL RLS level
      await database.withTenantTransaction(tenantAId, async (tx) => {
        const crossSelect = await tx.query<{ id: string }>(
          `SELECT "id" FROM "Article" WHERE "tenantId" = $1`,
          [tenantBId],
        );
        expect(crossSelect.rows).toHaveLength(0);

        const crossUpdate = await tx.query(
          `UPDATE "Article" SET "title" = 'Tampered' WHERE "tenantId" = $1`,
          [tenantBId],
        );
        expect(crossUpdate.rowCount).toBe(0);

        await expect(
          tx.query(
            `INSERT INTO "Article" ("id", "tenantId", "slug", "title", "status", "updatedAt")
             VALUES ($1, $2, $3, 'Cross Insert', 'DRAFT', NOW())`,
            [`cross-${suffix}`, tenantBId, `cross-${suffix}`],
          ),
        ).rejects.toThrow(/row-level security policy/i);
      });

      // 6. Connection pooling isolation (max=1 pool reuses the same backend PID)
      const client1 = await appPool.connect();
      let pid1: number;
      try {
        await client1.query('BEGIN');
        await client1.query(
          `SELECT set_config('app.current_tenant_id', $1, true)`,
          [tenantAId],
        );
        const r1 = await client1.query<{
          pid: number;
          count: string;
        }>(
          `SELECT pg_backend_pid() AS pid, COUNT(*)::text AS count FROM "Article"`,
        );
        pid1 = r1.rows[0].pid;
        expect(Number(r1.rows[0].count)).toBe(1);
        await client1.query('COMMIT');
      } finally {
        client1.release();
      }

      const client2 = await appPool.connect();
      try {
        // Same physical connection from max=1 pool must NOT retain Tenant A's setting
        const r2 = await client2.query<{
          pid: number;
          setting: string | null;
          count: string;
        }>(
          `SELECT pg_backend_pid() AS pid,
                  NULLIF(current_setting('app.current_tenant_id', true), '') AS setting,
                  COUNT(*)::text AS count
           FROM "Article"`,
        );
        expect(r2.rows[0].pid).toBe(pid1);
        expect(r2.rows[0].setting).toBeNull();
        expect(Number(r2.rows[0].count)).toBe(0);
      } finally {
        client2.release();
      }
    } finally {
      await database.withTenantTransaction(tenantAId, async (tx) => {
        await tx.query(`DELETE FROM "Article"`);
      });
      await database.withTenantTransaction(tenantBId, async (tx) => {
        await tx.query(`DELETE FROM "Article"`);
      });
      await appPool.query(
        `DELETE FROM "Tenant" WHERE "id" = ANY($1::text[])`,
        [[tenantAId, tenantBId]],
      );
    }
  });
});
