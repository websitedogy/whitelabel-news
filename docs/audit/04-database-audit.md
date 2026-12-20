# 04 — Prisma 7 & PostgreSQL Database Audit

**Files:** [schema.prisma](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/schema.prisma), [prisma7.config.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma7.config.ts), [prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts), [package.json](file:///c:/Users/vamsh/Music/whitelabel-news/backend/package.json)

---

## 1. Current State

- **Prisma CLI & Client:** Aligned at `7.10.1` (`prisma`, `@prisma/client`, `@prisma/adapter-pg`). `npx prisma generate` succeeds and writes the TypeScript client to `backend/src/generated/prisma/`.
- **Driver Adapter:** Uses `@prisma/adapter-pg` (`PrismaPg`) with `pg` `^8.23.1`.
- **Schema Coverage:** Only one model (`Tenant`) exists with `id`, `slug`, `name`, `customDomain`, `clerkOrgId`, `createdAt`, `updatedAt`.
- **Live PostgreSQL Connectivity:** **Unverified** (Docker Compose services have not been started; `prisma migrate` has not been run).

---

## 2. Database & Migration Findings

### 2.1 No Initial Migration & Unverified PostgreSQL Schema Sync
- **Severity:** High
- **Location:** [schema.prisma](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/schema.prisma), [prisma7.config.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma7.config.ts)
- **Problem:** `backend/prisma/migrations/` does not exist yet. No tables exist in PostgreSQL, and `TenantMiddleware` silently catches query errors (`catch {}`) when querying `prisma.tenant.findFirst(...)`.
- **Business Impact:** Production deployments cannot apply deterministic schema migrations (`prisma migrate deploy`), and tenant lookups fail silently at runtime.
- **Recommended Solution:** Start PostgreSQL, establish the initial migration (`prisma migrate dev --name init`), and add `prisma:migrate:deploy` to deployment scripts.
- **Verification Method:** Run `npx prisma migrate status` and confirm zero pending migrations against PostgreSQL.

### 2.2 Silent Connection Failure in `PrismaService.onModuleInit()`
- **Severity:** High
- **Location:** [prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts#L22-L31)
- **Problem:** `onModuleInit` wraps `await this.$connect()` in an empty `try { ... } catch {}`. Only `SKIP_DB_CONNECT === 'true'` is checked; in production, a broken `DATABASE_URL` or unreachable Postgres instance will allow the NestJS API to boot and fail on live user requests.
- **Business Impact:** Bad deployments pass startup checks and serve 500 errors to tenants.
- **Recommended Solution:** Fail fast when `NODE_ENV === 'production'` (or whenever `SKIP_DB_CONNECT !== 'true'`), logging and rethrowing connection errors during `onModuleInit()`.
- **Verification Method:** Boot backend with an invalid `DATABASE_URL` and assert process exits non-zero.

### 2.3 Missing Multi-Tenant Row Isolation (Prisma Extension & PostgreSQL RLS)
- **Severity:** Critical
- **Location:** [prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts), [schema.prisma](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/schema.prisma)
- **Problem:** There is no `tenantId` scoping enforcement in `PrismaService` (neither a Prisma Client `$extends` query interceptor nor PostgreSQL Row-Level Security policies via `SET LOCAL app.current_tenant_id`).
- **Business Impact:** Once Phase 2 adds `Article`, `User`, `Category`, `Subscription`, and `Media` tables, a single omitted `where: { tenantId }` clause in any service will leak or overwrite another publisher's data.
- **Recommended Solution:** Implement defense-in-depth:
  1. Require `tenantId` on all tenant-owned models with composite indexes (`@@index([tenantId, createdAt])`, `@@unique([tenantId, slug])`).
  2. Add a request-scoped / AsyncLocalStorage Prisma `$extends` helper (`forTenant(tenantId)`) that injects `tenantId` filters automatically.
  3. Enable PostgreSQL RLS policies on tenant-scoped tables and run queries inside transactions setting `app.current_tenant_id`.
- **Verification Method:** Write automated integration tests querying tenant B's record ID under tenant A's context and assert zero rows / `NotFoundException`.

### 2.4 Missing Domain Ownership, Membership, and Billing Models
- **Severity:** High
- **Location:** [schema.prisma](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/schema.prisma#L10-L18)
- **Problem:** `Tenant` stores `customDomain` as an unverified nullable string and `clerkOrgId` without local `User`, `TenantMembership` (roles/permissions), `DomainVerification` (`status`, `verificationToken`, `verifiedAt`), or `WebhookEvent` (idempotency) models.
- **Recommended Solution:** Expand `schema.prisma` in the pre-Phase-2 security hardening step before writing feature endpoints.

### 2.5 Unbounded `pg.Pool` Configuration & Implicit `dotenv` Dependency
- **Severity:** Low
- **Location:** [prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts#L17-L19), [prisma7.config.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma7.config.ts#L3)
- **Problem:**
  1. `new PrismaPg({ connectionString })` uses default `pg` pool settings without explicit `max`, `idleTimeoutMillis`, or `connectionTimeoutMillis` tuned for multi-instance API + Worker scaling.
  2. `prisma7.config.ts` executes `import "dotenv/config";`, which currently relies on `dotenv` being hoisted transitively rather than declared in `backend/package.json` `devDependencies`.
- **Recommended Solution:** Configure explicit `pg.Pool` limits via env vars and add `dotenv` to `backend/package.json` (or use Node 24 native `process.loadEnvFile()`).
