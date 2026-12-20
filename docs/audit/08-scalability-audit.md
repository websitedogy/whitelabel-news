# 08 — Production Scalability Audit

**Scope:** Multi-tenant scale projections (100 to 10,000+ white-label news portals, high-read public traffic + CMS writes + background indexing/email).

---

## 1. Current Bottlenecks & Scalability Risks

### 1.1 Coupled API & BullMQ Worker Runtime
- **Location:** [app.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/app.module.ts#L43)
- **Impact at Scale:** Scaling NestJS API containers behind a load balancer for reader/API bursts spawns N BullMQ worker pools simultaneously, exhausting Redis client connections and causing heavy newsletter/indexing jobs to starve HTTP request threads.
- **Target Architecture:** Separate `api` deployment (`main.ts`) and `worker` deployment (`worker.ts`) scaling independently on HTTP RPS vs. Redis queue depth.

### 1.2 Per-Request Database Lookup in `TenantMiddleware`
- **Location:** [tenant.middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/tenant.middleware.ts#L42-L64)
- **Impact at Scale:** Every single HTTP request (including high-volume public reader traffic) triggers a `prisma.tenant.findFirst({ where: { OR: [...] } })` query against PostgreSQL. Under viral news spikes, this adds unnecessary DB round-trips and connection pool pressure.
- **Target Architecture:**
  1. Cache verified `slug -> tenant` and `customDomain -> tenant` mappings in **Redis** with short TTL (e.g., 5 minutes) + explicit cache invalidation on tenant/domain update.
  2. Offload public news page reads via **Next.js ISR / on-demand revalidation** (`revalidateTag('tenant:${tenantId}:...')`) and Cloudflare CDN edge caching.

### 1.3 Unbounded PostgreSQL Connection Pool & Missing Read/Write Strategy
- **Location:** [prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts#L17-L19)
- **Impact at Scale:** Default `pg.Pool` settings across horizontally scaled API + Worker replicas can exhaust PostgreSQL `max_connections`.
- **Target Architecture:** Explicit `pg.Pool` sizing (`max`, `idleTimeoutMillis`), PgBouncer / managed connection pooler in transaction mode for API pods, and composite `(tenantId, ...)` indexes on every table.

### 1.4 Meilisearch Single-Index vs. Tenant-Scale Strategy
- **Location:** [meilisearch.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/search/meilisearch.service.ts)
- **Impact at Scale:** Currently unconfigured. As article counts grow across thousands of tenants, unindexed or unpartitioned queries degrade search latency.
- **Target Architecture:** Start with a shared `articles` index (`filterableAttributes: ['tenantId', 'status', 'categoryIds']`, `sortableAttributes: ['publishedAt']`) with mandatory `tenantId` filter + bulk indexing via BullMQ (`search-index` queue) rather than synchronous API calls.

### 1.5 Cloudflare R2, Images & Custom Domains at Edge Scale
- **Impact at Scale:**
  - Serving uploaded assets directly through NestJS would saturate API bandwidth. Presigned R2 URLs ([r2.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/r2.service.ts)) and Cloudflare Images direct uploads ([cloudflare-images.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/cloudflare-images.service.ts)) already follow the right **direct-to-edge** pattern, provided tenant path prefixes and MIME/size limits are enforced.
  - Custom domains for white-label portals require **Cloudflare for SaaS (Custom Hostnames)** or edge TLS automation; static `CORS_ORIGIN` env vars in [main.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/main.ts#L13) will block onboarding new custom domains without restarts.

### 1.6 E2E & Runtime Verification Gap
- **Observation:** `npm run test:e2e` in `backend/` could not verify runtime HTTP/Redis behavior inside the sandbox (`EACCES 127.0.0.1:60708` and `127.0.0.1:6379`). Load testing and container integration tests against live Postgres/Redis/Meilisearch must be run in CI/Docker before production launch.
