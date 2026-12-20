# Stage 0 — Security Test Results

**Execution Date:** 2026-11-30  

---

## 1. Commands Executed

| Target | Command | Result | Scope / Notes |
|---|---|---|---|
| Backend Prisma | `npx --no-install prisma generate` | **PASSED** | Generated Prisma Client `7.10.1` for `Tenant`, `User`, `TenantMembership`, `Article`. |
| Backend Build | `npm run build` (`nest build`) | **PASSED** | Zero TypeScript/NestJS build errors. |
| Backend Lint | `npm run lint` (`oxlint --type-aware src/ test/`) | **PASSED** | 0 warnings, 0 errors across 34 files. |
| Backend Unit & Security Suite | `npm test` (`vitest run`) | **PASSED (15/15)** | `src/app.controller.spec.ts` (1/1) + `src/auth/stage0-security.spec.ts` (14/14). |
| Frontend Typecheck | `npx --no-install tsc --noEmit` | **PASSED** | Zero TypeScript errors. |
| Frontend Lint | `npm run lint` (`eslint`) | **PASSED** | Zero ESLint errors. |
| Backend E2E (Outside Sandbox) | `npm run test:e2e` | **PARTIAL (1 passed, 1 failed)** | `test/app.e2e-spec.ts` **PASSED** (1/1); `test/rls-postgres.e2e-spec.ts` **FAILED** on PostgreSQL authentication (`postgres` credentials rejected on `127.0.0.1:5432`). |

---

## 2. Detailed Security Test Case Coverage

| # | Required Test Case | Automated Test (`stage0-security.spec.ts` / `rls-postgres.e2e-spec.ts`) | Status |
|---|---|---|---|
| 1 | Tenant A cannot access Tenant B articles | `stage0-security.spec.ts` (`applyTenantScopeToOperation` `findMany`/`findUnique`) + `rls-postgres.e2e-spec.ts` | **Unit/Query Guard PASSED**; Live DB E2E **FAILED (DB auth)** |
| 2 | Tenant A cannot modify Tenant B articles | `stage0-security.spec.ts` (`updateMany`/`create`/`update` cross-tenant rejection) + `rls-postgres.e2e-spec.ts` | **Unit/Query Guard PASSED**; Live DB E2E **FAILED (DB auth)** |
| 3 | Spoofed tenant headers are rejected | `stage0-security.spec.ts` (`TenantMiddleware` & `ClerkAuthGuard` reject `x-tenant-id`, `x-tenant-slug`, `x-tenant-host` with `403`) | **PASSED** |
| 4 | User without membership is denied | `stage0-security.spec.ts` (`ClerkAuthGuard` rejects missing `TenantMembership` and mismatched `org_id` with `403`) | **PASSED** |
| 5 | User with insufficient role is denied | `stage0-security.spec.ts` (`VIEWER` denied `403` for `@RequireRoles('OWNER', 'ADMIN')`; `ADMIN` passes) | **PASSED** |
| 6 | Redis keys cannot expose another tenant's data | `stage0-security.spec.ts` (in-memory `RedisService` wrapper isolates keys & namespace `SCAN`/`unlink`) | **PASSED (In-memory Redis client)**; Live Redis **UNVERIFIED** |
| 7 | Search cannot return another tenant's content | `stage0-security.spec.ts` (`MeilisearchService` forces `tenantId` filter and blocks cross-tenant index/delete) | **PASSED (Mocked Meili HTTP client)**; Live Meilisearch **UNVERIFIED** |
| 8 | Background jobs cannot process unauthorized tenant data | `stage0-security.spec.ts` (`DefaultProcessor` / `TenantQueueService` throws `UnrecoverableError`) | **PASSED (Mocked Prisma)**; Live BullMQ/Redis **UNVERIFIED** |
| 9 | Database RLS prevents cross-tenant access | `stage0-security.spec.ts` (verifies `migration.sql` `FORCE ROW LEVEL SECURITY` + `set_config` local GUC); `rls-postgres.e2e-spec.ts` (live Postgres) | **Contract PASSED**; **Live PostgreSQL Verification FAILED (DB auth on host `127.0.0.1:5432`, Docker not running)** |
| 10 | Public routes remain accessible only as intended | `stage0-security.spec.ts` (`APP_GUARD` = `ClerkAuthGuard`; `@Public()` only on `AppController`; unauthenticated non-public throws `401`) + `app.e2e-spec.ts` | **PASSED** |

---

## 3. Exact E2E Failure Observed

```
FAIL test/rls-postgres.e2e-spec.ts > PostgreSQL RLS Live Verification (e2e) > enforces PostgreSQL RLS across Tenant A and Tenant B on a real connection pool
PrismaClientKnownRequestError:
Authentication failed against the database server, the provided database credentials for `postgres` are not valid
```

**Root Cause:** Docker Desktop (`//./pipe/dockerDesktopLinuxEngine`) was not running during execution, and a host PostgreSQL service listening on `127.0.0.1:5432` rejected the default `postgres:postgres` credentials in `backend/.env`.

---

## 4. How to Complete Live Runtime Verification

1. Start Docker Desktop and launch `docker compose up -d` (or update `backend/.env` `DATABASE_URL` to a dedicated PostgreSQL database).
2. Apply migrations:
   - `cd backend && npx prisma migrate deploy`
3. Re-run E2E tests:
   - `cd backend && npm run test:e2e`
4. Confirm `rls-postgres.e2e-spec.ts` and `app.e2e-spec.ts` both pass before declaring Stage 0 complete and proceeding to Stage 1.
