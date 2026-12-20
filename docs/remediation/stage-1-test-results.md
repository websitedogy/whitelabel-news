# Stage 1 — Regression & Security Test Results

**Execution Date:** 2026-12-01  

---

## 1. Backend Verification

| Check | Command | Result | Details |
|---|---|---|---|
| Prisma Generate & Migrate | `npx prisma generate && npx prisma migrate deploy && npx prisma migrate status` | **PASSED** | Applied `20261201000000_stage1_hardening`; database schema up to date (`whitelabel_app` runtime + `postgres` migration role). |
| TypeScript / Nest Build | `npm run build` (`nest build`) | **PASSED** | Emitted both `dist/main.js` (API) and `dist/worker.js` (Worker). |
| Static Analysis | `npm run lint` (`oxlint --type-aware src/ test/`) | **PASSED** | **0 warnings, 0 errors** across 50 files. |
| Unit & Security Specs | `npm test` (`vitest run`) | **PASSED (3 files, 22/22 tests)** | `app.controller.spec.ts` (1/1), `stage0-security.spec.ts` (14/14), `stage1-hardening.spec.ts` (7/7). |
| Live E2E Suites | `npm run test:e2e` (`vitest run --config ./vitest.config.e2e.ts`) | **PASSED (4 files, 11/11 tests)** | `rls-postgres.e2e-spec.ts` (1/1), `infra-isolation.e2e-spec.ts` (2/2), `app.e2e-spec.ts` (1/1), `stage1-hardening.e2e-spec.ts` (7/7). |
| Standalone API & Worker Processes | Spawn `node --env-file=.env dist/main.js` (`PORT=4099`) and `node --env-file=.env dist/worker.js` + `SIGTERM` lifecycle | **PASSED** | `GET /api/v1/health/live` -> `200`; `GET /api/v1/health/ready` -> `200` (`postgres: up`, `redis: up`, `meilisearch: up`); `BullMQ Worker runtime started.`; both processes logged `Flushing logs and shutting down logger.` and exited `0` on `SIGTERM`. |

### Live E2E Coverage Verified in `stage1-hardening.e2e-spec.ts` (7/7)
1. `GET /api/v1/health/live` (`200 OK`) and `GET /api/v1/health/ready` (`200 OK` probing live PostgreSQL, Redis, Meilisearch) + Helmet `x-content-type-options: nosniff` header.
2. `POST /api/v1/webhooks/razorpay` rejects missing/invalid HMAC signatures (`401`), accepts valid HMAC computed from `req.rawBody` (`200`, `duplicate: false`), and deduplicates replays against PostgreSQL `WebhookEvent` (`200`, `duplicate: true`).
3. Dynamic CORS `OPTIONS` preflight allows `http://localhost:3000` and verified PostgreSQL custom domains (`customDomainVerifiedAt != null`), while rejecting unverified custom domains and unknown origins.
4. Global `ClerkAuthGuard` blocks unauthenticated `POST /api/v1/tenants/domains/challenge` (`401`).
5. Standalone `WorkerModule` boots via `NestFactory.createApplicationContext` and shuts down cleanly (`enableShutdownHooks()`).
6. Full custom domain DNS TXT challenge & verification E2E (`POST /api/v1/tenants/domains/challenge` + `verify`): rejects invalid DTO/extra properties (`400`), rejects `VIEWER` role (`403`), issues challenge for `ADMIN` (`201`), verifies TXT record (`201`, `READY_FOR_EDGE_SSL`), persists `customDomainVerifiedAt` & `customDomainExpiresAt` in PostgreSQL, and immediately unlocks dynamic CORS for the verified domain.
7. `HealthService.checkReadiness()` returns `not_ready` when a dependency is unreachable without leaking internal connection errors.

---

## 2. Frontend Verification

| Check | Command | Result | Details |
|---|---|---|---|
| TypeScript | `npx --no-install tsc --noEmit` | **PASSED** | Zero errors. |
| ESLint | `npm run lint` | **PASSED** | Zero warnings/errors. |
| Production Build (Missing Clerk Key) | `npm run build` (without `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`) | **FAILED CLOSED (Expected)** | `assertProductionClerkEnv()` aborted prerendering with `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is required in production.` |
| Production Build (With Local `.env.local` Dev Key) | `npm run build` | **PASSED** | `next build --turbopack` loaded `.env.local`, compiled, and prerendered cleanly with `<ClerkProvider>` active and `assertProductionClerkEnv()` intact. |
