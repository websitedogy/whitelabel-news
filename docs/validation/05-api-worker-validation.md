# 05 — API & Worker Validation

**Entrypoints:** [main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts) (`AppModule`) and [worker.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/worker.ts) (`WorkerModule`)

---

## 1. Process Isolation & Lifecycle Validation

| Check | Evidence | Verdict |
|---|---|---|
| **Independent API Startup** | `node --env-file=.env dist/main.js` (`PORT=4099`) logged `API runtime listening on port 4099.` and served `GET /api/v1/health/live` (`200`) and `/ready` (`200`) without loading `DefaultProcessor`. | **PASS** |
| **Independent Worker Startup** | `node --env-file=.env dist/worker.js` logged `BullMQ Worker runtime started.` independently via `NestFactory.createApplicationContext(WorkerModule)`. | **PASS** |
| **Graceful Shutdown (`SIGTERM`)** | `app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true })` triggered `Flushing logs and shutting down logger.` (`AxiomLoggerService.onModuleDestroy`), Redis `quit()`, Prisma `$disconnect()` + `pool.end()`, and exited `0` for both `dist/main.js` and `dist/worker.js`. | **PASS** |
| **Redis Connection Handling** | `RedisService` configures `lazyConnect: true`, `maxRetriesPerRequest: null`, `'error'` event logging, and `quit()` on shutdown (`infra-isolation.e2e-spec.ts`). | **PASS** |
| **Prisma Connection Handling** | `PrismaService` uses bounded `pg.Pool`, fails fast on startup (`$connect()`), logs pool errors, and closes pool cleanly on destroy. | **PASS** |
| **BullMQ Job Processing & Membership Validation** | Live Redis `Queue`/`Worker` executes authorized jobs (`TenantMembership` `ACTIVE` in PostgreSQL) and rejects cross-tenant jobs (`ForbiddenException` at enqueue, `UnrecoverableError` in `DefaultProcessor`). | **PASS** |
| **BullMQ Retry Behavior & Failed Job Handling** | In `stage2-validation.e2e-spec.ts`, transient failure with `attempts: 3, backoff: { type: 'fixed', delay: 50 }` retried and succeeded on attempt 2 (`transientAttempts = 2`), while unauthorized job threw `UnrecoverableError` on attempt 1 (`unrecoverableAttempts = 1`, zero retries) and emitted `failed`. | **PASS** |
