# Stage 0 — Critical Security Remediation Report

**Project:** `whitelabel-news`  
**Date:** 2026-11-30  
**Scope:** Resolution of Critical findings `C-01`, `C-02`, and `C-03` from `docs/audit/` (plus supporting `H-05` custom domain verification and `H-06` non-silent DB connection handling).

---

## 1. Issues Addressed

| ID | Issue | Code Implementation Status | Live Runtime Verification Status |
|---|---|---|---|
| **C-01** | Client-supplied tenant headers (`x-tenant-id`, `x-tenant-slug`, `x-tenant-host`) trusted | **Implemented in Code** | Verified via unit/security tests & E2E HTTP boot (`app.e2e-spec.ts`) |
| **C-02** | `ClerkAuthGuard` did not enforce tenant membership, RBAC, or global `APP_GUARD` | **Implemented in Code** | Verified via unit/security tests; live Clerk JWT verification requires Clerk keys |
| **C-03** | Missing tenant isolation across DB (Prisma/RLS), Redis, BullMQ, Meilisearch, and R2 | **Implemented in Code** | Unit/contract tests pass; **Live PostgreSQL RLS & Redis/Meilisearch runtime verification PENDING** (see `stage-0-test-results.md`) |

**Stage 0 Completion Gate:** **NOT YET SIGNED OFF FOR LIVE POSTGRESQL RLS.** All code controls and unit security tests are implemented and passing, but live PostgreSQL RLS verification (`rls-postgres.e2e-spec.ts`) failed database authentication against host `127.0.0.1:5432` and Docker Desktop was not running. Stage 0 must remain open until `prisma migrate deploy` and `rls-postgres.e2e-spec.ts` pass against a live PostgreSQL instance.

---

## 2. Files Modified & Created

### Frontend
- [frontend/src/middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/middleware.ts) — Strips incoming untrusted `x-tenant-id`, `x-tenant-slug`, and `x-tenant-host` headers; protects `/dashboard(.*)`, `/admin(.*)`, `/editor(.*)`, `/settings(.*)` via `createRouteMatcher` + `auth.protect()`; fails closed in `NODE_ENV === "production"` if Clerk keys are missing.
- [frontend/src/lib/api-client.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/api-client.ts) — Removed client-controlled `tenantSlug` / `x-tenant-slug` header injection, strips any spoofed `x-tenant-*` headers, attaches `Authorization: Bearer <token>`, and safely handles `204 No Content`.

### Backend — Database & RLS
- [backend/prisma/schema.prisma](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/schema.prisma) — Added `TenantStatus`, `TenantRole`, `MembershipStatus`, `ArticleStatus`, `customDomainVerifiedAt`, `domainVerificationToken`, `User`, `TenantMembership`, and minimal `Article` isolation model with composite `(tenantId, ...)` unique/index constraints.
- [backend/prisma/migrations/20261130000000_stage0_security_rls/migration.sql](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/migrations/20261130000000_stage0_security_rls/migration.sql) — Initial DDL plus `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` policies on `"TenantMembership"` and `"Article"` using `current_setting('app.current_tenant_id', true)`.
- [backend/src/prisma/prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts) — Added `assertValidTenantId`, `applyTenantScopeToOperation`, `withTenantTransaction(tenantId, fn)` (executes transaction-local `set_config('app.current_tenant_id', validTenantId, true)` + scoped transaction proxy), and `forTenant(tenantId)` Prisma `$extends` client; removed silent `catch {}` from `onModuleInit()`.

### Backend — Authentication, Authorization & Tenant Resolution
- [backend/src/auth/public.decorator.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/public.decorator.ts) — `@Public()` route opt-out decorator.
- [backend/src/auth/roles.decorator.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/roles.decorator.ts) — `@RequireRoles(...TenantRole[])` RBAC decorator.
- [backend/src/auth/tenant.decorator.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/tenant.decorator.ts) — `@CurrentTenant()` and `@CurrentAuth()`.
- [backend/src/auth/clerk.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/clerk.service.ts) — Added `CLERK_AUTHORIZED_PARTIES` support to `verifyToken`.
- [backend/src/auth/tenant.middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/tenant.middleware.ts) — Rejects `x-tenant-id`, `x-tenant-slug`, and `x-tenant-host` with `403 Forbidden`; resolves `req.tenantCandidate` only from active, ownership-verified, routed, SSL-ready custom-domain registry records.
- [backend/src/auth/clerk-auth.guard.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/clerk-auth.guard.ts) — Global fail-closed guard (`APP_GUARD`): rejects spoofed headers, allows `@Public()` routes with read-only `isPublicCandidate` context, verifies Clerk Bearer JWT, resolves local DB `User`, checks `clerkOrgId` consistency, verifies active `TenantMembership` inside a tenant-scoped transaction, and enforces `@RequireRoles(...)`.
- [backend/src/app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts) & [backend/src/app.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.controller.ts) — Registered `ClerkAuthGuard` as global `APP_GUARD`; explicitly marked `GET /` and `GET /health` `@Public()` and removed tenant context leak from `/health`.

### Backend — Infrastructure Isolation
- [backend/src/redis/redis.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/redis/redis.service.ts) — Added `buildTenantKey`, `getForTenant`, `setForTenant`, `delForTenant`, `invalidateTenantNamespace` (`SCAN` + prefix guard), and Redis `'error'` event logging.
- [backend/src/queues/tenant-queue.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/queues/tenant-queue.service.ts), [backend/src/queues/default.processor.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/queues/default.processor.ts), [backend/src/queues/queues.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/queues/queues.module.ts) — Added `TenantQueueService` and worker-side `verifyTenantJobAuthorization` throwing `UnrecoverableError` on missing/inactive tenant or non-member `initiatedByUserId`.
- [backend/src/search/meilisearch.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/search/meilisearch.service.ts) — Added `ensureArticleIndexSettings`, `buildTenantFilter`, `indexDocumentForTenant`, `searchForTenant`, and `deleteDocumentForTenant` with mandatory `tenantId` filtering and ownership checks.
- [backend/src/storage/r2.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/r2.service.ts) — Added `buildTenantObjectKey` (`tenants/${tenantId}/...`), `assertTenantKeyOwnership`, path traversal rejection, and safe MIME allowlist (`image/jpeg`, `image/png`, `image/webp`, `image/avif`, `application/pdf`).

### Security Tests Added
- [backend/src/auth/stage0-security.spec.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/stage0-security.spec.ts) — Unit & contract security suite covering all 10 required scenarios.
- [backend/test/rls-postgres.e2e-spec.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/test/rls-postgres.e2e-spec.ts) — Live PostgreSQL connection-pool RLS verification suite.

---

## 3. Remaining Risks & Next Gate

1. **Live PostgreSQL RLS Verification Pending:** `rls-postgres.e2e-spec.ts` must pass against a live PostgreSQL server with `20261130000000_stage0_security_rls` applied.
2. **Stage 1 High Findings Remain Open:** API/Worker separation (`H-01`), `app.enableShutdownHooks()` (`H-02`), `rawBody: true` + Razorpay webhook endpoint (`H-03`), `ValidationPipe`/`helmet`/`@nestjs/throttler` (`H-04`), dynamic CORS (`H-07`), and readiness `/health` checks (`H-08`) remain scheduled for Stage 1.
3. **Clerk & R2/Meilisearch Live Credentials:** End-to-end verification against live Clerk JWTs, Meilisearch container, Redis container, and Cloudflare R2 credentials has not yet run.
