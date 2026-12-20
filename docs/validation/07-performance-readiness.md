# 07 — Performance & Scalability Readiness

**Note:** No load-test benchmark has been executed yet; therefore **zero multi-thousand tenant capacity claims are made here**. This document defines the baseline architecture and required load-test scenarios before production scaling.

---

## 1. Current Scalability Enablers & Known Bottlenecks

- **Enablers Ready:** Separated API (`dist/main.js`) and Worker (`dist/worker.js`) runtimes; bounded `pg.Pool` (`PG_POOL_MAX`); Redis CORS custom-domain cache (`60s` TTL); composite `(tenantId, ...)` PostgreSQL indexes; direct-to-edge presigned R2 & Cloudflare Images architecture.
- **Known Pre-Scale Bottlenecks:**
  1. `TenantMiddleware` still queries PostgreSQL per request for custom-domain registry resolution (needs Redis caching with invalidation before viral traffic).
  2. `ThrottlerGuard` currently uses default in-memory storage (needs Redis throttler storage when scaling API horizontally beyond 1 instance).
  3. Frontend reader caching / ISR (`revalidateTag('tenant:...')`) will be implemented alongside Phase 2 public article routes.

---

## 2. Recommended Pre-Production Load-Test Scenarios (k6 / autocannon)

| Scenario | Target Endpoint / Component | Concurrency / Profile | Target SLOs to Measure |
|---|---|---|---|
| **1. Concurrent API & Rate Limit** | `GET /api/v1/health/ready`, `GET /api/v1/health/live`, authenticated CMS endpoints | 100 -> 500 VUs, 5m ramp | p95 < 100ms, 0 unhandled 5xx, accurate `429` enforcement |
| **2. Multi-Tenant Contention** | 50+ distinct verified custom domains concurrently | 200 VUs evenly distributed across tenants | Zero cross-tenant cache/RLS bleed; stable `pg.Pool` wait time |
| **3. Database Pool Saturation** | Concurrent `withTenantTransaction` reads/writes | `PG_POOL_MAX=20` under 200 concurrent requests | Zero connection timeout errors (`5000ms`), verify PgBouncer transaction mode if needed |
| **4. Redis Cache & Invalidation** | `getForTenant` / `setForTenant` + concurrent `invalidateTenantNamespace` | 1,000 ops/sec | p99 < 5ms; `SCAN` cursor invalidation does not block Redis event loop |
| **5. Meilisearch Multi-Tenant Search** | `searchForTenant` across 10k+ seeded articles across 100 tenants | 100 QPS | p95 < 50ms with `tenantId` filter |
| **6. BullMQ Worker Throughput** | Enqueue 5,000 tenant jobs (`search-index`, `email`) into Redis & drain via `dist/worker.js` | Burst 5,000 jobs | Sustained jobs/sec, memory stability, clean `SIGTERM` drain |
| **7. Public News Traffic Spike** | Next.js SSR/ISR storefront routes under `10x` burst | 500–1,000 req/s | CDN hit ratio > 90%, origin CPU < 70% |
