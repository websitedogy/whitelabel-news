import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Pool } from 'pg';

const mode = process.argv[2] === 'status' ? 'status' : 'deploy';
const migrationsDir = resolve(process.cwd(), 'sql/migrations');
const connectionString =
  process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

if (!connectionString) {
  console.error(
    'DATABASE_URL or MIGRATION_DATABASE_URL must be configured.',
  );
  process.exit(1);
}

if (!existsSync(migrationsDir)) {
  console.error(`Migrations directory not found: ${migrationsDir}`);
  process.exit(1);
}

const migrationFolders = readdirSync(migrationsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .filter((name) => existsSync(join(migrationsDir, name, 'migration.sql')))
  .sort();

const pool = new Pool({ connectionString, max: 1 });

async function getAppliedMigrations(client, readOnly) {
  const appTbl = await client.query(`
    SELECT to_regclass('public._app_migrations')::text AS tbl
  `);
  const legacyTbl = await client.query(`
    SELECT to_regclass('public._prisma_migrations')::text AS tbl
  `);

  if (!readOnly) {
    await client.query(`
      CREATE TABLE IF NOT EXISTS "_app_migrations" (
        "migration_name" TEXT PRIMARY KEY,
        "checksum" TEXT NOT NULL,
        "applied_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    if (legacyTbl.rows[0]?.tbl) {
      await client.query(`
        INSERT INTO "_app_migrations" ("migration_name", "checksum", "applied_at")
        SELECT p.migration_name, COALESCE(p.checksum, ''), COALESCE(p.finished_at, NOW())
        FROM "_prisma_migrations" p
        WHERE p.finished_at IS NOT NULL AND p.rolled_back_at IS NULL
        ON CONFLICT ("migration_name") DO NOTHING
      `);
    }
    const res = await client.query(
      'SELECT "migration_name" FROM "_app_migrations"',
    );
    return new Set(res.rows.map((r) => r.migration_name));
  }

  const applied = new Set();
  if (appTbl.rows[0]?.tbl) {
    const res = await client.query(
      'SELECT "migration_name" FROM "_app_migrations"',
    );
    for (const row of res.rows) applied.add(row.migration_name);
  }
  if (legacyTbl.rows[0]?.tbl) {
    const res = await client.query(`
      SELECT migration_name FROM "_prisma_migrations"
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
    `);
    for (const row of res.rows) applied.add(row.migration_name);
  }
  return applied;
}

try {
  const client = await pool.connect();
  try {
    const applied = await getAppliedMigrations(client, mode === 'status');
    const pending = migrationFolders.filter((name) => !applied.has(name));

    console.log(
      `${migrationFolders.length} migrations found in sql/migrations`,
    );

    if (mode === 'status') {
      if (pending.length === 0) {
        console.log('Database schema is up to date!');
        process.exitCode = 0;
      } else {
        console.log('Pending migrations:', pending.join(', '));
        process.exitCode = 1;
      }
    } else {
      for (const name of pending) {
        const sql = readFileSync(
          join(migrationsDir, name, 'migration.sql'),
          'utf8',
        );
        const checksum = createHash('sha256').update(sql).digest('hex');
        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query(
            `INSERT INTO "_app_migrations" ("migration_name", "checksum")
             VALUES ($1, $2)`,
            [name, checksum],
          );
          await client.query('COMMIT');
          console.log(`Applied migration: ${name}`);
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        }
      }
      if (pending.length === 0) {
        console.log('No pending migrations to apply.');
      }
    }
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
