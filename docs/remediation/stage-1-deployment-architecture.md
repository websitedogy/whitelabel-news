# Stage 1 — Deployment & Runtime Architecture

**Project:** `whitelabel-news`  

---

## 1. Process Topology

```
                        ┌──────────────────────────────┐
                        │  Edge / Reverse Proxy (TLS)  │
                        │  Custom Domains & Subdomains │
                        └──────────────┬───────────────┘
                                       │
                 ┌─────────────────────┴─────────────────────┐
                 ▼                                           ▼
  ┌─────────────────────────────┐             ┌─────────────────────────────┐
  │   Frontend (Next.js 15)     │             │    Backend API (NestJS)     │
  │ - ClerkProvider (fail-closed│             │ - main.ts -> AppModule      │
  │ - Strips x-tenant-* headers │────────────▶│ - Helmet, Throttler, Pipes  │
  │ - Protects CMS routes       │  Bearer JWT │ - Global ClerkAuthGuard     │
  └─────────────────────────────┘             │ - Dynamic CORS, /api/v1     │
                                              │ - QueuesModule (Producer)   │
                                              └──────────────┬──────────────┘
                                                             │
       ┌─────────────────────────┬───────────────────────────┼─────────────────────────┐
       ▼                         ▼                           ▼                         ▼
┌─────────────┐          ┌──────────────┐            ┌───────────────┐         ┌──────────────┐
│ PostgreSQL  │          │    Redis     │            │  Meilisearch  │         │  Worker      │
│ (whitelabel │          │ (Cache +     │            │ (articles idx │         │  worker.ts   │
│  _app role  │◀─────────│  BullMQ)     │◀───────────│  tenantId     │◀────────│ WorkerModule │
│  FORCE RLS) │          └──────────────┘            │  filterable)  │         │ DB-checked   │
└─────────────┘                                      └───────────────┘         └──────────────┘
```

---

## 2. Separate Runtime Commands

### Backend API
- **Development:** `cd backend && npm run start:dev` (`src/main.ts`)
- **Production:** `cd backend && npm run start:prod` (`node dist/main.js`)
- **Lifecycle:** Uses `app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true })` to close HTTP listeners, BullMQ producer queues, Redis, PostgreSQL `pg.Pool`, and Axiom logs cleanly.

### Backend BullMQ Worker
- **Development:** `cd backend && npm run start:worker:dev` (`nest start --watch --entryFile worker`)
- **Production:** `cd backend && npm run start:worker:prod` (`node dist/worker.js`)
- **Responsibilities:** Consumes BullMQ queues via `WorkerQueuesModule` (`DefaultProcessor`), validates active tenant and `TenantMembership` in PostgreSQL using the restricted `whitelabel_app` role, and drains in-flight jobs cleanly on `SIGTERM`/`SIGINT`.

### Database Migrations (Owner Role Only)
- **Migrate Deploy:** `cd backend && npm run prisma:migrate:deploy` (uses `MIGRATION_DATABASE_URL` when set so the runtime `DATABASE_URL` stays restricted to `whitelabel_app` `NOSUPERUSER NOBYPASSRLS`).

### Frontend
- **Development:** `cd frontend && npm run dev`
- **Production Build & Start:** `cd frontend && npm run build && npm run start`. Configure `AUTH_ACCESS_TOKEN_SECRET`, `AUTH_TOKEN_SECRET`, `TENANT_CONTEXT_SECRET`, and `RESEND_API_KEY` for the backend; local development values belong in gitignored environment files.

---

## 3. Custom Domain & SSL Readiness Flow

1. Tenant `OWNER` or `ADMIN` requests a challenge (`POST /api/v1/tenants/domains/challenge` with `{ "domain": "news.example.com" }`).
2. Backend validates FQDN (`ValidationPipe`), checks domain uniqueness, generates a `wl-verify-*` token, clears prior verification timestamps, and returns `_whitelabel-challenge.news.example.com` TXT instructions (`sslReadiness: PENDING_DNS_VERIFICATION`).
3. Tenant adds the DNS TXT record and triggers `POST /api/v1/tenants/domains/verify`.
4. Backend resolves DNS TXT records (`DNS_TXT_RESOLVER`), confirms exact token match, sets `customDomainVerifiedAt` + 30-day `customDomainExpiresAt`, invalidates Redis CORS cache, and returns `READY_FOR_EDGE_SSL` (ready for Cloudflare for SaaS Custom Hostname / ACME certificate issuance).
5. Both `TenantMiddleware` and `CorsOriginService` accept custom domains only when `customDomainVerifiedAt != null` and `customDomainExpiresAt` is non-expired.
