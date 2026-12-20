# 10 — Recommended Prioritized Action Plan

**Gate Rule:** Do **NOT** start Phase 2 (articles, categories, newsroom workflows, subscriptions, reader portal features) until **Stage 0 (Critical Security & Runtime Blockers)** and **Stage 1 (Core Production Hardening)** are completed and verified.

---

## Stage 0 — Critical Security & Multi-Tenant Blockers (Must Complete Before Phase 2)

1. **Fix Tenant Resolution & Eliminate Header Spoofing (`C-01`, `H-05`)**
   - Remove trust of client-supplied `x-tenant-slug` / `x-tenant-host` in `backend/src/auth/tenant.middleware.ts` and `frontend/src/lib/api-client.ts`.
   - Strip untrusted incoming `x-tenant-*` headers in `frontend/src/middleware.ts`.
   - Implement platform-domain-aware `Host` parsing + verified `customDomainVerifiedAt` check (`Cloudflare for SaaS` / DNS TXT verification).
2. **Enforce Global Auth, Tenant Membership & RBAC (`C-02`, `H-09`)**
   - Add `User` and `TenantMembership` (with `role`, `status`) models to `backend/prisma/schema.prisma`.
   - Register global `ClerkAuthGuard` (`APP_GUARD`) + `@Public()` decorator + `TenantMembershipGuard` verifying `auth.userId` + `auth.orgId` against `tenant`.
   - Enforce `authorizedParties` in `ClerkService.verifySessionToken`.
   - Protect frontend admin/CMS routes in `frontend/src/middleware.ts` via `createRouteMatcher` + `auth.protect()`.
3. **Implement Defense-in-Depth Tenant Isolation Wrappers (`C-03`)**
   - **Prisma & PostgreSQL:** Add `PrismaService.forTenant(tenantId)` extension + PostgreSQL RLS policies for all tenant-owned tables.
   - **Meilisearch:** Configure `filterableAttributes: ['tenantId', ...]` and create `searchForTenant(tenantId, ...)` enforcing `tenantId` filter.
   - **Cloudflare R2:** Require `tenantId` in `R2Service` methods, enforcing `tenants/${tenantId}/...` key prefixing and MIME allowlists (`M-04`).
   - **Redis & BullMQ:** Add tenant-prefixed key builder in `RedisService` and typed `TenantJobPayload` validation in `QueuesModule`.

---

## Stage 1 — Architecture, Runtime & Webhook Hardening (Complete Before Feature Expansion)

4. **Separate API and Worker Processes (`H-01`)**
   - Create `backend/src/worker.ts` (`WorkerModule`) for BullMQ `@Processor` consumers and keep `backend/src/main.ts` (`AppModule`) strictly for HTTP/enqueueing.
5. **Harden NestJS Bootstrap, Webhooks & Health Checks (`H-02`, `H-03`, `H-04`, `H-07`, `H-08`, `M-06`)**
   - Enable `rawBody: true` and `app.enableShutdownHooks()` in `backend/src/main.ts`.
   - Add `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, `helmet`, `@nestjs/throttler`, and URI versioning (`/api/v1`).
   - Implement dynamic CORS origin resolver backed by Redis-cached verified tenant domains.
   - Build `/api/v1/webhooks/razorpay` with `rawBody` signature check + PostgreSQL `WebhookEvent` idempotency table.
   - Replace stub `/api/health` with `@nestjs/terminus` liveness/readiness checks probing Postgres, Redis, and Meilisearch.
6. **Verify Live Database Migrations & Connectivity (`H-06`, `L-01`, `L-02`)**
   - Start `docker compose up -d` (after adding Meilisearch healthcheck) and run `npx prisma migrate dev --name init`.
   - Remove silent `catch {}` in `PrismaService.onModuleInit()` and `TenantMiddleware`.
   - Add startup env validation schemas for both `backend/` and `frontend/` (`M-05`).

---

## Stage 2 — Reliability, Observability & Frontend Polish (Before Beta / Staging)

7. **Observability & Telemetry Enrichment (`M-02`, `M-03`)**
   - Add `nestjs-cls` (`AsyncLocalStorage`) correlation (`requestId`, `tenantId`) across Axiom logs and Sentry tags.
   - Add `RedisService` `'error'` listener, `Axiom.onError` handler, and BullMQ `defaultJobOptions` (`attempts`, `backoff`, retention limits).
   - Add PostHog tenant group tracking and frontend `global-error.tsx` Sentry boundary.
8. **Rich Editor & Email Queue Hardening (`M-01`, `M-06`)**
   - Install `@tailwindcss/typography`, validate TipTap ProseMirror JSON, and sanitize rendered HTML.
   - Route Resend emails through a dedicated BullMQ `email` queue with idempotency keys and tenant domain verification.
9. **Hygiene & E2E CI (`L-03`, `L-04`)**
   - Remove unused `@nestjs/observe` / `@nestjs/mau` dependencies, configure `pg.Pool` limits + OpenAPI docs, and run full E2E integration tests in Docker/CI against live Postgres, Redis, and Meilisearch.

---

## Exit Criteria to Unlock Phase 2

- [ ] Zero **Critical** issues remaining (`C-01`, `C-02`, `C-03` verified with automated cross-tenant tests).
- [ ] All **High** issues (`H-01`–`H-09`) resolved and verified against running Docker services (`postgres`, `redis`, `meilisearch`).
- [ ] `prisma migrate status`, `nest build`, `vitest` (unit + e2e), `next build`, `tsc --noEmit`, and linters all pass cleanly.
