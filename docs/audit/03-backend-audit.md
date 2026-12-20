# 03 — Backend Modular Architecture Audit

**Application:** `backend/` (`NestJS 12.0.1`, ESM `"type": "module"`, `TypeScript 6.0.2`, `Vitest 4.1.2`)

---

## 1. Module Inventory & Wiring Status

| Module | Files | Global? | Status |
|---|---|---|---|
| `ConfigModule` | [app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts#L22-L25) | Yes (`isGlobal: true`) | Implemented (lacks schema validation). |
| `SentryModule` | [app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts#L26), [instrument.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/instrument.ts) | Root + `APP_FILTER` | Implemented (`SentryGlobalFilter` registered; live DSN unverified). |
| `LoggingModule` | [logging.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/logging/logging.module.ts), [axiom-logger.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/logging/axiom-logger.service.ts) | Yes | Partially implemented (`onError` & shutdown hooks missing). |
| `PrismaModule` | [prisma.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.module.ts), [prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts) | Yes | Partially implemented (swallows connect failure; no tenant RLS/extension). |
| `RedisModule` | [redis.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/redis/redis.module.ts), [redis.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/redis/redis.service.ts) | Yes | Partially implemented (no `'error'` event handler; no key namespacing). |
| `QueuesModule` | [queues.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/queues/queues.module.ts), [default.processor.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/queues/default.processor.ts) | No | Partially implemented (coupled to HTTP API process; no tenant job contract). |
| `AuthModule` | [auth.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/auth.module.ts), [clerk.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/clerk.service.ts), [clerk-auth.guard.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/clerk-auth.guard.ts), [tenant.middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/tenant.middleware.ts), [tenant.decorator.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/tenant.decorator.ts) | Yes | Partially implemented (header spoofing + missing membership verification). |
| `SearchModule` | [search.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/search/search.module.ts), [meilisearch.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/search/meilisearch.service.ts) | Yes | Partially implemented (bare SDK client only). |
| `StorageModule` | [storage.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/storage.module.ts), [r2.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/r2.service.ts), [cloudflare-images.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/cloudflare-images.service.ts) | Yes | Partially implemented (no tenant path prefixing or upload validation). |
| `BillingModule` | [billing.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/billing/billing.module.ts), [razorpay.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/billing/razorpay.service.ts) | Yes | Partially implemented (no webhook endpoint, no `rawBody: true`, no idempotency). |
| `EmailModule` | [email.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/email/email.module.ts), [resend.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/email/resend.service.ts) | Yes | Partially implemented (bare SDK client; no queue/templates). |

---

## 2. Architecture Review

### 2.1 API and Worker Responsibilities Are Coupled
- **Severity:** High
- **Location:** [app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts#L43), [queues.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/queues/queues.module.ts#L1-L16)
- **Observation:** `AppModule` imports `QueuesModule`, which registers `DefaultProcessor` (`@Processor('default')`). As a result, starting the HTTP API (`node dist/main`) simultaneously starts BullMQ worker consumers inside the same Node.js event loop.
- **Impact:**
  1. Horizontally scaling HTTP replicas spawns redundant BullMQ workers (each opening Redis connections).
  2. CPU/IO-intensive background jobs (image processing, bulk newsletters, Meilisearch re-indexing) degrade API p99 latency.
  3. Zero-downtime HTTP restarts can abort in-flight long-running jobs.
- **Recommendation:** Split into `ApiModule` (`main.ts`) that only enqueues jobs (`BullModule.registerQueue`), and `WorkerModule` (`worker.ts` using `NestFactory.createApplicationContext`) that registers `@Processor(...)` consumers.

### 2.2 Lifecycle Shutdown Hooks Disabled (`onModuleDestroy` Never Runs)
- **Severity:** High
- **Location:** [main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts#L6-L18)
- **Observation:** `app.enableShutdownHooks()` is not called. Consequently, `PrismaService.onModuleDestroy()`, `RedisService.onModuleDestroy()`, and `AxiomLoggerService.onModuleDestroy()` (`await this.axiom.flush()`) do not execute on `SIGTERM`/`SIGINT`.
- **Impact:** Buffered Axiom logs are lost on deploy/restart, and PostgreSQL/Redis connections are dropped ungracefully.

### 2.3 Overuse of `@Global()` Modules
- **Severity:** Low
- **Location:** `prisma.module.ts`, `redis.module.ts`, `auth.module.ts`, `search.module.ts`, `storage.module.ts`, `billing.module.ts`, `email.module.ts`, `logging.module.ts`
- **Observation:** Nearly every infrastructure module is decorated with `@Global()`. While acceptable for cross-cutting primitives (`PrismaModule`, `LoggingModule`, `AuthModule`), making domain-adjacent services (`BillingModule`, `SearchModule`, `StorageModule`, `EmailModule`) global hides module dependencies and complicates isolated unit testing.
- **Recommendation:** Keep `PrismaModule`, `RedisModule`, `LoggingModule`, and `AuthModule` global; export `SearchModule`, `StorageModule`, `BillingModule`, and `EmailModule` via explicit `imports` in feature modules.

### 2.4 Unused Scaffold Dependencies (`@nestjs/observe`, `@nestjs/mau`)
- **Severity:** Low
- **Location:** [package.json](file:///c:/Users/vamsh/Music/whitelabel-news/backend/package.json#L27-L50)
- **Observation:** `@nestjs/observe` and `@nestjs/mau` remain in `dependencies`/`devDependencies` from `@nestjs/cli` scaffolding even though Sentry + Axiom were selected for observability.
