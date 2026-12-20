# 04 — Database Reliability & PostgreSQL RLS Validation

**Database Engine:** PostgreSQL 16 (isolated local cluster `127.0.0.1:5435`, database `whitelabel_news`)  
**ORM:** Prisma 7 (`7.10.1`) with `@prisma/adapter-pg` and bounded `pg.Pool`  

---

## 1. Reliability & Security Checks

| Check | Result | Observed Evidence |
|---|---|---|
| **Migration Consistency** | **PASS** | `npx prisma migrate status` reported 2 migrations applied (`20261130000000_stage0_security_rls` and `20261201000000_stage1_hardening`) and `Database schema is up to date!`. |
| **Restricted Application Role** | **PASS** | Runtime `DATABASE_URL` connects as `whitelabel_app`; SQL catalog query confirmed `rolsuper = false` and `rolbypassrls = false` (`rls-postgres.e2e-spec.ts`). Schema owner (`postgres`) is isolated to `MIGRATION_DATABASE_URL` for DDL migrations only. |
| **RLS Enforcement (`FORCE`)** | **PASS** | `pg_class` confirmed `relrowsecurity = true` and `relforcerowsecurity = true` on `Article` and `TenantMembership`; `pg_policies` confirmed `article_tenant_isolation` and `tenant_membership_isolation` (`stage2-validation.e2e-spec.ts`). |
| **Connection Pooling & Tx Isolation** | **PASS** | `PrismaService` uses explicit `pg.Pool` (`PG_POOL_MAX=20`, `idleTimeoutMillis=30000`, `connectionTimeoutMillis=5000`); `pg.Pool({ max: 1 })` reuse test proved `set_config('app.current_tenant_id', ..., true)` resets to `NULL` after `COMMIT` (`rls-postgres.e2e-spec.ts`). |
| **Indexes & Constraints** | **PASS** | `pg_indexes` verified `Article_tenantId_slug_key`, `Article_tenantId_status_idx`, `TenantMembership_tenantId_userId_key`, and `WebhookEvent_provider_eventId_key` (`stage2-validation.e2e-spec.ts`). |
| **Backup (`pg_dump`)** | **PASS** | Executed `pg_dump.exe -Fc` against live `whitelabel_news` cleanly without disturbing existing data. |
| **Restore (`pg_restore`)** | **PASS** | Restored dump into temporary `whitelabel_news_restore_test` via `pg_restore.exe`; verified `_prisma_migrations = 2`, `pg_policies = 2`, and `relforcerowsecurity = 2` (`2|2|2`), then dropped only the temporary verification database. |
