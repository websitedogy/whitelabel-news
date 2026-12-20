# 06 — Infrastructure & Integrations Audit

**Scope:** Docker Compose, Environment Variables, Redis & BullMQ, Meilisearch, Cloudflare R2 & Images, Resend, Sentry, Axiom, and PostHog.

---

## 1. Docker Compose & Environment Management

### 1.1 Docker Compose Review
- **File:** [docker-compose.yml](file:///c:/Users/vamsh/Music/whitelabel-news/docker-compose.yml)
- **Implemented:** Defines `postgres:16-alpine` (port 5432, healthcheck via `pg_isready`), `redis:7-alpine` (port 6379, healthcheck via `redis-cli ping`), and `getmeili/meilisearch:v1.12` (port 7700) with persistent named volumes.
- **Gaps & Risks:**
  1. **No healthcheck on `meilisearch`:** Dependent services cannot wait on Meilisearch readiness (`condition: service_healthy`).
  2. **Hardcoded credentials:** `POSTGRES_PASSWORD: postgres` and `MEILI_MASTER_KEY: dev_meili_master_key_change_me` are hardcoded directly in `docker-compose.yml` rather than parameterized with `${...:-...}` defaults.
  3. **No `backend/.env` startup validation:** Neither `backend` (`ConfigModule.forRoot`) nor `frontend` validates required env vars on startup (`Joi` / `Zod`).
  4. **Committed local `.env` risk:** [backend/.env](file:///c:/Users/vamsh/Music/whitelabel-news/backend/.env) exists on disk (gitignored via root `.gitignore` and `backend/.gitignore`), containing the matching dev Meilisearch key. Ensure `.env` is never committed and rotate keys outside local dev.
  5. **Runtime Status:** Docker services were **not** started during this audit; container startup and port reachability remain **Unverified**.

---

## 2. Redis & BullMQ Architecture

- **Files:** [redis.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/redis/redis.service.ts), [app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts#L27-L38), [queues.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/queues/queues.module.ts), [default.processor.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/queues/default.processor.ts)
- **Findings:**
  1. **API/Worker Coupling (High):** `DefaultProcessor` runs in the same NestJS process as HTTP controllers.
  2. **Unhandled Redis `'error'` Event (Medium):** `RedisService` creates `new Redis(...)` without `this.client.on('error', ...)` logging. In Node.js, unhandled `EventEmitter` `'error'` events can terminate the process.
  3. **Missing BullMQ `defaultJobOptions` (Medium):** No `attempts`, exponential `backoff`, `removeOnComplete`, or `removeOnFail` retention limits are configured on `BullModule.forRootAsync` or queues, risking unbounded Redis memory growth and silent job drops.
  4. **No Tenant Context Contract (High):** Jobs lack a mandatory `{ tenantId }` metadata envelope and worker-side tenant/correlation logging.
  5. **Runtime Status:** Unverified (`EACCES` observed against `127.0.0.1:6379` in sandboxed `test:e2e`).

---

## 3. Meilisearch Indexing Strategy

- **File:** [meilisearch.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/search/meilisearch.service.ts)
- **Findings:**
  - Currently only instantiates `new Meilisearch({ host, apiKey })`.
  - **Missing:** Index bootstrapper (`articles` index), `filterableAttributes` including `'tenantId'`, `'status'`, `'categorySlug'`, `'publishedAt'`, `sortableAttributes`, and a forced tenant-scoped `searchForTenant(tenantId, query, options)` wrapper.
  - **Risk:** Without `tenantId` configured in `filterableAttributes` and enforced server-side, a shared index leaks cross-tenant articles (including unpublished drafts if unguarded).
  - **Recommended Strategy:** Use a shared `articles` index with mandatory `tenantId` filter enforcement for normal workloads, or per-tenant indexes / Meilisearch Tenant Tokens for enterprise isolation.

---

## 4. Cloudflare R2 & Cloudflare Images Integration

- **Files:** [r2.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/r2.service.ts), [cloudflare-images.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/cloudflare-images.service.ts), [cloudflare-images.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/cloudflare-images.ts)
- **Findings:**
  1. **Arbitrary Object Key Risk (Critical/High):** `R2Service.createPresignedUploadUrl(key, contentType)` and `createPresignedDownloadUrl(key)` accept any raw `key` string. Without enforcing `tenants/${tenantId}/...` inside the service, a bug in a caller can overwrite or read another tenant's objects.
  2. **Missing Upload Constraints (Medium):** Presigned `PutObjectCommand` does not restrict `ContentLength` or validate against an allowlist of safe MIME types (e.g., disallowing `text/html` / `image/svg+xml` on public buckets to avoid stored XSS).
  3. **Cloudflare Images Direct Upload (Medium):** `CloudflareImagesService.createDirectUploadUrl()` sends a `POST` without `metadata` (e.g., `tenantId`) or expiry controls, and `fetch()` has no timeout (`AbortSignal.timeout`) or retry handling.

---

## 5. Resend Email Architecture

- **File:** [resend.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/email/resend.service.ts)
- **Findings:**
  - Instantiates `new Resend(apiKey)` and exposes `defaultFrom`.
  - **Missing:** Dedicated BullMQ `email` queue processor (so HTTP requests never block on Resend API latency), tenant-branded `from` / `replyTo` domain verification checks, idempotency keys (`Idempotency-Key`), and Resend Svix webhook handling for bounces/complaints.

---

## 6. Monitoring, Error Tracking & Logging (Sentry, Axiom, PostHog)

- **Files:** [instrument.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/instrument.ts), [axiom-logger.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/logging/axiom-logger.service.ts), [main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts), [posthog.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/posthog.ts)
- **Findings:**
  1. **Axiom Logs Lost on Shutdown (High):** `AxiomLoggerService.onModuleDestroy()` calls `await this.axiom.flush()`, **but** `app.enableShutdownHooks()` is not called in `main.ts`, so `flush()` never runs on graceful shutdown.
  2. **Unhandled Axiom Background Errors (Medium):** `Axiom` client emits background ingestion failures via `axiom.onError`, which is not configured.
  3. **Missing Correlation & Tenant Context (Medium):** Logs do not automatically attach `requestId` / `traceId` or `tenantId` (e.g., via `nestjs-cls` / `AsyncLocalStorage`), making multi-tenant incident triage hard.
  4. **PostHog Tenant Grouping Missing (Medium):** Client-side `posthog.init` captures pageviews globally without tenant `group` analytics (`posthog.group('tenant', tenantId)`).
