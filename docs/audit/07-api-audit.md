# 07 — API, Webhooks & HTTP Security Audit

**Files:** [main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts), [app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts), [app.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.controller.ts), [razorpay.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/billing/razorpay.service.ts)

---

## 1. Current HTTP Surface

- **Global Prefix:** `/api` configured in [main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts#L11).
- **Routes Currently Exposed:**
  - `GET /api` (`AppController.getHello()`) — scaffold greeting.
  - `GET /api/health` (`AppController.getHealth()`) — returns `{ status: 'ok', tenant }` without probing Postgres, Redis, or Meilisearch.

---

## 2. API Design, Security & Webhook Findings

### 2.1 Razorpay Webhook Raw Body Missing (`rawBody: true` Not Enabled)
- **Severity:** High
- **Location:** [main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts#L6-L8), [razorpay.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/billing/razorpay.service.ts#L28-L39)
- **Problem:** `RazorpayService.verifyWebhookSignature(rawBody, signature)` expects the exact raw request body string, **but** `NestFactory.create(AppModule, { bufferLogs: true })` does not set `rawBody: true`. Without `rawBody: true`, Express parses JSON and discards the raw payload bytes, causing HMAC signature verification to fail on re-serialized JSON or forcing insecure workarounds.
- **Additional Webhook Gaps:** No `/api/v1/webhooks/razorpay` controller exists yet, and there is no `WebhookEvent` deduplication table for idempotency against Razorpay retries.

### 2.2 Missing Global Input Validation (`ValidationPipe`), `helmet`, and Rate Limiting
- **Severity:** High
- **Location:** [main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts), [app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts)
- **Problem:**
  1. `app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))` is missing (and `class-validator` / `class-transformer` or `nestjs-zod` are not installed).
  2. `helmet` security headers are missing.
  3. `@nestjs/throttler` rate limiting is missing (critical for auth endpoints, search endpoints, presigned upload endpoints, and webhook endpoints).

### 2.3 Missing API Versioning & Standardized Error Envelope
- **Severity:** Medium
- **Location:** [main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts#L11)
- **Problem:** Only `app.setGlobalPrefix('api')` is configured. `app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' })` (producing `/api/v1/...`) is absent. Additionally, there is no standardized JSON error response envelope (`code`, `message`, `requestId`, `timestamp`) alongside `SentryGlobalFilter`.

### 2.4 Static `CORS_ORIGIN` Incompatible With White-Label Custom Domains
- **Severity:** High
- **Location:** [main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts#L12-L15)
- **Problem:** `origin: process.env.CORS_ORIGIN?.split(',') ?? ['http://localhost:3000']` is static from env vars. In a white-label SaaS where publishers attach custom domains (`news.publisherA.com`, `daily.publisherB.org`), every new verified tenant domain would fail CORS browser requests unless the backend env var is redeployed.
- **Current Resolution:** Dynamic CORS checks the static `CORS_ORIGIN` allowlist or an exact, verified custom-domain registry record in Redis/PostgreSQL. Wildcard and platform-subdomain rules are not supported.

### 2.5 Stubbed Health Endpoint (`/api/health`)
- **Severity:** High
- **Location:** [app.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.controller.ts#L13-L19)
- **Problem:** `GET /api/health` returns `{ status: 'ok', tenant }` unconditionally, even if PostgreSQL, Redis, or Meilisearch are down, and echoes `tenant` context on an unauthenticated endpoint.
- **Recommended Solution:** Separate liveness (`/api/v1/health/live`) from readiness (`/api/v1/health/ready`, checking Postgres `SELECT 1`, Redis `PING`, and Meilisearch `/health`) using `@nestjs/terminus`, without leaking internal tenant resolution state publicly.
