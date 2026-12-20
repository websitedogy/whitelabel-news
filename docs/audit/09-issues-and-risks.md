# 09 — Consolidated Issues and Risks Register

Every identified issue from the repository audit is cataloged below with severity, exact file location, problem description, business impact, recommended solution, and verification method.

---

## Critical Issues (Block Phase 2)

### C-01: Client-Supplied Tenant Spoofing (`x-tenant-slug` / `x-tenant-host`)
- **Severity:** Critical
- **File Location:** [backend/src/auth/tenant.middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/tenant.middleware.ts#L28-L35), [frontend/src/lib/api-client.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/api-client.ts#L16-L24), [frontend/src/middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/middleware.ts#L18-L29)
- **Problem Description:** `TenantMiddleware` trusts incoming `x-tenant-slug` and `x-tenant-host` HTTP headers ahead of the `Host` header, and `frontend/src/lib/api-client.ts` sends `x-tenant-slug` from client state. Any external client can forge `x-tenant-slug` to impersonate another tenant.
- **Business Impact:** Complete cross-tenant isolation bypass; an attacker can read or mutate another newsroom's data once business routes are added.
- **Recommended Solution:** Never trust frontend-supplied `tenantId`/`tenantSlug`. Strip incoming `x-tenant-*` headers at the edge/middleware. Derive authenticated admin tenant context strictly from verified Clerk `org_id` + DB `TenantMembership`, and derive public storefront tenant context strictly from verified `Host` (or an HMAC-signed internal proxy header).
- **Verification Method:** Integration test sending `x-tenant-slug: victim-tenant` with User A's credentials or `tenant-a.example.com` `Host`; assert `403 Forbidden` or that `victim-tenant` is never resolved.

### C-02: Missing User-to-Tenant Membership & RBAC Enforcement in `ClerkAuthGuard`
- **Severity:** Critical
- **File Location:** [backend/src/auth/clerk-auth.guard.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/clerk-auth.guard.ts#L15-L37), [backend/src/auth/clerk.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/clerk.service.ts#L27-L35), [backend/src/app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts)
- **Problem Description:** `ClerkAuthGuard` validates JWT signature only; it never checks `request.auth.orgId === request.tenant.clerkOrgId` or DB membership, does not check `authorizedParties`, and is not registered as a global `APP_GUARD` (fail-open if a developer omits `@UseGuards(ClerkAuthGuard)`).
- **Business Impact:** Authenticated users of Tenant A can access Tenant B endpoints; unannotated routes default to public access.
- **Recommended Solution:** Register `ClerkAuthGuard` globally via `APP_GUARD` with explicit `@Public()` opt-out; enforce a `TenantMembershipGuard` verifying active membership and role (`OWNER`, `ADMIN`, `EDITOR`, `AUTHOR`) against `TenantMembership` and `clerkOrgId`; configure `authorizedParties` in `verifyToken`.
- **Verification Method:** E2E test matrix covering: unauthenticated request (`401`), wrong-tenant JWT (`403`), insufficient role (`403`), and valid tenant member (`200`).

### C-03: No Tenant Isolation Enforcement Across Database, Search, Storage, Cache, and Queues
- **Severity:** Critical
- **File Location:** [backend/src/prisma/prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts), [backend/src/search/meilisearch.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/search/meilisearch.service.ts), [backend/src/storage/r2.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/r2.service.ts), [backend/src/redis/redis.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/redis/redis.service.ts), [backend/src/queues/queues.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/queues/queues.module.ts)
- **Problem Description:** All data/infra services expose unscoped SDK clients: no Prisma `$extends` tenant filter or PostgreSQL RLS, no Meilisearch `filterableAttributes: ['tenantId']` / forced filter, no R2 `tenants/{tenantId}/` path enforcement, no Redis `tenant:{tenantId}:` key namespace, and no BullMQ `tenantId` payload validation.
- **Business Impact:** High probability of cross-tenant data leaks, cache poisoning, search result leakage, or unauthorized R2 object overwrite during Phase 2.
- **Recommended Solution:** Implement mandatory tenant-scoped wrappers/extensions (`prisma.forTenant(tenantId)`, PostgreSQL RLS policies, `MeilisearchService.searchForTenant(tenantId, ...)`, `R2Service` enforcing `tenants/${tenantId}/` prefix, `RedisService` key builder, and typed `TenantJobPayload` validation).
- **Verification Method:** Automated cross-tenant isolation test suite attempting cross-tenant DB reads, search queries, R2 key access, Redis lookups, and BullMQ jobs -> all must fail/return empty.

---

## High Issues

### H-01: Coupled API & BullMQ Worker Execution in Single Process
- **Severity:** High
- **File Location:** [backend/src/app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts#L43), [backend/src/queues/queues.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/queues/queues.module.ts#L1-L16)
- **Problem Description:** `QueuesModule` registers `@Processor('default')` inside `AppModule`, coupling BullMQ workers directly to the HTTP server process.
- **Business Impact:** Scaling API instances duplicates workers, spikes Redis connections, and degrades HTTP tail latency during heavy jobs.
- **Recommended Solution:** Split into an API entrypoint (`main.ts` -> producer queues only) and a dedicated Worker entrypoint (`worker.ts` -> `NestFactory.createApplicationContext(WorkerModule)`).
- **Verification Method:** Boot API and Worker separately; verify HTTP process does not consume queue jobs while Worker process executes them.

### H-02: Missing `app.enableShutdownHooks()` Causes Log Loss & Ungraceful Disconnects
- **Severity:** High
- **File Location:** [backend/src/main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts#L6-L18)
- **Problem Description:** `enableShutdownHooks()` is not called, so `AxiomLoggerService.onModuleDestroy()` (`axiom.flush()`), `PrismaService.onModuleDestroy()`, and `RedisService.onModuleDestroy()` never execute on `SIGTERM`/`SIGINT`.
- **Business Impact:** Buffered logs are dropped on deployments and DB/Redis connections terminate abruptly.
- **Recommended Solution:** Call `app.enableShutdownHooks()` before `app.listen(...)`.
- **Verification Method:** Send `SIGINT`/`SIGTERM` to running Nest process and verify `onModuleDestroy` hooks flush logs and close connections cleanly.

### H-03: Missing `rawBody: true` & Missing Webhook Endpoint / Idempotency for Razorpay
- **Severity:** High
- **File Location:** [backend/src/main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts#L6-L8), [backend/src/billing/razorpay.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/billing/razorpay.service.ts#L28-L39)
- **Problem Description:** `NestFactory.create` lacks `rawBody: true`, no webhook controller exists, and no `WebhookEvent` deduplication table exists.
- **Business Impact:** Razorpay webhook signature verification will fail against parsed JSON, and duplicate webhook retries can double-process subscription state changes.
- **Recommended Solution:** Enable `rawBody: true`, build `POST /api/v1/webhooks/razorpay` reading `req.rawBody`, verify `x-razorpay-signature`, and persist processed event IDs in PostgreSQL `WebhookEvent` with unique constraint.
- **Verification Method:** Replay a signed Razorpay webhook fixture twice: first returns `200` and processes once; invalid signature returns `401`; second replay is idempotently ignored.

### H-04: Missing Global `ValidationPipe`, `helmet`, and Rate Limiting (`@nestjs/throttler`)
- **Severity:** High
- **File Location:** [backend/src/main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts), [backend/src/app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts)
- **Problem Description:** No request DTO validation (`ValidationPipe`), security headers (`helmet`), or rate limiting (`ThrottlerGuard`) are configured.
- **Business Impact:** Endpoints are exposed to mass-assignment (`forbidNonWhitelisted` absent), malformed payloads, missing browser security headers, and brute-force/DoS abuse.
- **Recommended Solution:** Install `class-validator`, `class-transformer`, `helmet`, and `@nestjs/throttler`; register `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, `app.use(helmet())`, and global rate limiting.
- **Verification Method:** Send unknown JSON properties -> `400 Bad Request`; verify `X-Content-Type-Options` / `Strict-Transport-Security` headers and `429 Too Many Requests` on burst traffic.

### H-05: Custom-Domain Ownership & Registry Resolution
- **Severity:** High
- **File Location:** [backend/src/auth/tenant.middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/tenant.middleware.ts#L45-L78), [frontend/src/middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/middleware.ts#L4-L16), [backend/prisma/schema.prisma](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/schema.prisma#L14)
- **Problem Description:** The previous host parser did not consistently bind tenant resolution to ownership, routing, and TLS verification.
- **Business Impact:** Unverified or misrouted domains could be associated with the wrong tenant.
- **Current Resolution:** Only exact records in the verified custom-domain registry resolve. Root and `www` aliases are independently verified; platform subdomain fallback is removed.
- **Verification Method:** Unit and API tests cover alias uniqueness, separate ownership challenges, readiness gating, and host/Origin resolution.

### H-06: Silent Database Connection Failure in `PrismaService` & Missing Migrations
- **Severity:** High
- **File Location:** [backend/src/prisma/prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts#L22-L31), [backend/prisma/schema.prisma](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/schema.prisma)
- **Problem Description:** `onModuleInit()` swallows `$connect()` errors in `catch {}`, `TenantMiddleware` swallows DB errors in `catch {}`, and `prisma/migrations/` does not exist yet.
- **Business Impact:** Production instances boot cleanly while disconnected from PostgreSQL, failing silently or returning 500s on live traffic.
- **Recommended Solution:** Rethrow `$connect()` failures unless `SKIP_DB_CONNECT === 'true'`, generate initial Prisma migration (`prisma migrate dev --name init`), and remove silent `catch {}` from `TenantMiddleware`.
- **Verification Method:** Start backend with invalid `DATABASE_URL` (without `SKIP_DB_CONNECT=true`) and assert non-zero exit; run `prisma migrate status` on live Postgres.

### H-07: Static `CORS_ORIGIN` Breaks Dynamic White-Label Custom Domains
- **Severity:** High
- **File Location:** [backend/src/main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts#L12-L15)
- **Problem Description:** CORS allows only static comma-separated origins from `CORS_ORIGIN` env var.
- **Business Impact:** Customer-configured white-label domains will receive browser CORS errors when calling API endpoints unless backend env vars are edited and restarted.
- **Current Resolution:** Dynamic CORS validates exact custom-domain registry records and requires ownership, routing, SSL, and unexpired verification. No platform-subdomain allowance exists.
- **Verification Method:** Preflight remains rejected after TXT ownership alone and is allowed only after domain readiness; unverified and unknown origins are rejected.

### H-08: Stubbed `/api/health` Endpoint Without Dependency Readiness Probes
- **Severity:** High
- **File Location:** [backend/src/app.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.controller.ts#L13-L19)
- **Problem Description:** `/api/health` returns hardcoded `{ status: 'ok', tenant }` without probing Postgres, Redis, or Meilisearch, and leaks resolved `tenant` metadata publicly.
- **Business Impact:** Orchestrators/load balancers route traffic to unhealthy pods with broken DB/Redis connectivity.
- **Recommended Solution:** Implement `/api/v1/health/live` and `/api/v1/health/ready` (`@nestjs/terminus`) checking Postgres, Redis, and Meilisearch, without exposing `tenant` details.
- **Verification Method:** Stop Redis/Postgres and assert `/api/v1/health/ready` returns `503 Service Unavailable`.

### H-09: Silent Frontend Clerk Bypass & Unprotected Admin Routes
- **Severity:** High
- **File Location:** [frontend/src/middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/middleware.ts#L31-L45), [frontend/src/app/layout.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/layout.tsx#L25-L37)
- **Problem Description:** Missing Clerk keys silently skip `ClerkProvider` and `clerkMiddleware`, and no route matcher enforces `auth.protect()` on admin/CMS paths.
- **Business Impact:** Accidental deployment without Clerk env vars exposes unprotected admin pages; no production fail-closed guard.
- **Recommended Solution:** Add startup env schema validation failing production builds/boot when Clerk keys are missing, and configure `createRouteMatcher` protecting CMS/admin routes.
- **Verification Method:** Request `/dashboard` unauthenticated -> redirects/returns unauthorized; build with `NODE_ENV=production` and empty Clerk key -> fails fast.

---

## Medium Issues

### M-01: Missing `@tailwindcss/typography` & TipTap HTML XSS Sanitization
- **Severity:** Medium
- **File Location:** [frontend/src/components/editor/rich-text-editor.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/components/editor/rich-text-editor.tsx#L38-L44), [frontend/package.json](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/package.json)
- **Problem Description:** `prose` classes are used without `@tailwindcss/typography` installed, and TipTap emits raw HTML without sanitization or ProseMirror JSON validation.
- **Business Impact:** Unstyled rich text and potential stored XSS when rendering user-authored articles.
- **Recommended Solution:** Install `@tailwindcss/typography`, persist validated TipTap JSON on backend, and sanitize rendered HTML with `isomorphic-dompurify`.
- **Verification Method:** Inject `<script>` / `onerror=` attributes into editor payload and confirm stripped output + styled typography.

### M-02: Unhandled Redis `'error'` Event & Unbounded BullMQ Job Retention
- **Severity:** Medium
- **File Location:** [backend/src/redis/redis.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/redis/redis.service.ts#L13-L18), [backend/src/app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts#L27-L38)
- **Problem Description:** `ioredis` instance has no `.on('error', ...)` listener, and BullMQ lacks `defaultJobOptions` (`attempts`, `backoff`, `removeOnComplete`, `removeOnFail`).
- **Business Impact:** Redis hiccups can emit unhandled error crashes, and completed/failed job hashes grow Redis memory indefinitely.
- **Recommended Solution:** Attach structured error logging on `this.client.on('error', ...)` and set sensible `defaultJobOptions` + Dead-Letter alerting.
- **Verification Method:** Simulate Redis disconnect and verify process stays alive and logs structured error; inspect completed job retention count in Redis.

### M-03: Missing Request Correlation IDs, Axiom `onError`, and PostHog Tenant Context
- **Severity:** Medium
- **File Location:** [backend/src/logging/axiom-logger.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/logging/axiom-logger.service.ts#L16-L65), [frontend/src/lib/posthog.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/posthog.ts)
- **Problem Description:** Logs lack `requestId`/`tenantId` correlation via `AsyncLocalStorage`, Axiom client lacks `onError` handler, and PostHog does not associate events with `tenantId`.
- **Business Impact:** Hard to trace cross-service requests or filter logs/analytics per white-label tenant.
- **Recommended Solution:** Introduce request-scoped `AsyncLocalStorage` (`nestjs-cls`) injecting `requestId` and `tenantId` into Axiom logs and Sentry scope (`Sentry.setTag('tenantId', ...)`), attach `axiom.onError`, and call `posthog.group('tenant', ...)` on frontend.
- **Verification Method:** Trigger test request and confirm Axiom event and Sentry trace include `requestId` and `tenantId`.

### M-04: Missing R2 Presigned Upload Constraints (Size, MIME Allowlist) & Fetch Timeout on Cloudflare Images
- **Severity:** Medium
- **File Location:** [backend/src/storage/r2.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/r2.service.ts#L31-L49), [backend/src/storage/cloudflare-images.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/cloudflare-images.service.ts#L29-L54)
- **Problem Description:** Presigned R2 PUT URLs do not enforce MIME allowlists (allowing `text/html` / `image/svg+xml` XSS risk) or max content length; Cloudflare Images `fetch` lacks `AbortSignal.timeout`.
- **Business Impact:** Arbitrary file/malware/HTML hosting on R2 bucket and hung requests if Cloudflare API stalls.
- **Recommended Solution:** Validate MIME types against safe allowlist, enforce `ContentLength` / presigned POST conditions, and add `signal: AbortSignal.timeout(10_000)` to Cloudflare API calls.
- **Verification Method:** Request presigned upload for `text/html` -> `400 Bad Request`.

### M-05: Missing Env Schema Validation (`ConfigModule` & Frontend Env)
- **Severity:** Medium
- **File Location:** [backend/src/app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts#L22-L25), [frontend/src/app/layout.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/layout.tsx)
- **Problem Description:** Environment variables are read ad-hoc via `process.env` or `ConfigService.get` without schema validation.
- **Business Impact:** Typos or missing secrets in production fail late at runtime instead of failing fast at startup.
- **Recommended Solution:** Add Zod/Joi validation schema in `ConfigModule.forRoot({ validationSchema / validate })` and frontend `src/env.ts`.
- **Verification Method:** Boot with missing required production var -> immediate descriptive startup error.

### M-06: Missing API URI Versioning, Standardized Error Envelope, and Synchronous Resend Risk
- **Severity:** Medium
- **File Location:** [backend/src/main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts#L11), [backend/src/email/resend.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/email/resend.service.ts), [frontend/src/lib/api-client.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/api-client.ts#L32-L38)
- **Problem Description:** API has no `/api/v1` versioning or unified error response format; `apiFetch` fails on `204` responses; `ResendService` lacks an async queue wrapper, verified tenant domain support, and idempotency keys.
- **Business Impact:** Breaking API changes affect clients; empty HTTP responses throw JSON parse errors; synchronous email calls block API handlers.
- **Recommended Solution:** Enable `VersioningType.URI` (`v1`), add standard exception filter wrapper, guard `204`/empty bodies in `apiFetch`, and route Resend emails through a BullMQ `email` queue.
- **Verification Method:** Test `204` response in `apiFetch`; verify `/api/v1/health/live` routes and standardized error JSON shape.

---

## Low Issues

### L-01: Docker Compose Missing Meilisearch Healthcheck & Hardcoded Dev Secrets
- **Severity:** Low
- **File Location:** [docker-compose.yml](file:///c:/Users/vamsh/Music/whitelabel-news/docker-compose.yml#L1-L40)
- **Problem Description:** `meilisearch` has no `healthcheck`, and Postgres/Meilisearch credentials are hardcoded rather than parameterized.
- **Business Impact:** Local orchestration cannot wait for Meilisearch readiness; copy-pasting compose config risks weak secrets.
- **Recommended Solution:** Add `wget`/`curl` healthcheck to `meilisearch` (`/health`) and parameterize credentials via `${VAR:-default}`.
- **Verification Method:** Run `docker compose up -d` and verify `docker compose ps` reports all 3 services `(healthy)`.

### L-02: Implicit `dotenv` Dependency in `prisma7.config.ts`
- **Severity:** Low
- **File Location:** [backend/prisma7.config.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma7.config.ts#L3), [backend/package.json](file:///c:/Users/vamsh/Music/whitelabel-news/backend/package.json)
- **Problem Description:** `prisma7.config.ts` imports `"dotenv/config"` without `dotenv` listed in `backend/package.json`.
- **Business Impact:** Strict package managers or future dependency pruning can break `prisma generate` / `prisma migrate`.
- **Recommended Solution:** Add `dotenv` to `devDependencies` (or replace with Node 24's built-in `process.loadEnvFile()`).
- **Verification Method:** Run `npm run prisma:generate` in a clean install.

### L-03: Unused Scaffold Dependencies (`@nestjs/observe`, `@nestjs/mau`)
- **Severity:** Low
- **File Location:** [backend/package.json](file:///c:/Users/vamsh/Music/whitelabel-news/backend/package.json#L27-L50)
- **Problem Description:** `@nestjs/observe` and `@nestjs/mau` remain in `package.json` from `@nestjs/cli` despite Sentry + Axiom being chosen.
- **Business Impact:** Unnecessary dependency surface and supply-chain/audit noise.
- **Recommended Solution:** Remove unused `@nestjs/observe` and `@nestjs/mau` packages when convenient.
- **Verification Method:** Confirm `npm run build` and `npm test` pass after removal.

### L-04: Missing `pg.Pool` Limits & Missing OpenAPI/Swagger Documentation
- **Severity:** Low
- **File Location:** [backend/src/prisma/prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts#L17-L19), [backend/src/main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts)
- **Problem Description:** `PrismaPg` uses default unbounded pool behavior, and no Swagger/OpenAPI spec (`@nestjs/swagger`) is configured.
- **Business Impact:** Harder frontend/API contract alignment and suboptimal connection pool tuning under load.
- **Recommended Solution:** Configure `pg.Pool` limits via env vars and add `@nestjs/swagger` in non-production / protected docs route.
- **Verification Method:** Inspect `/api/docs` in dev and verify `PG_POOL_MAX` is applied.
