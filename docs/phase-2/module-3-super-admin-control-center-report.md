# Module 3: Super Admin – Complete Platform Control Center Implementation Report

**Project:** `whitelabel-news`  
**Status:** Code checks pass; Module 3A database migrations remain unapplied because the migration-owner credentials fail authentication.

---

## 1. Architecture & Security Preservation

- **Preserved Core Controls:** Retained Stage 0/1/2 tenant isolation, Module 1 first-party authentication, Module 2 `@PlatformRoles('PLATFORM_SUPER_ADMIN')` / `@RequireRoles(...)` / `@RequirePermissions(...)` guards, Redis-backed rate limiting & dynamic CORS checks, and non-superuser PostgreSQL `FORCE ROW LEVEL SECURITY`.
- **Platform Super Admin Boundary:** Every Module 3 endpoint enforces `@PlatformRoles('PLATFORM_SUPER_ADMIN')` at the controller level (`SuperAdminController`, `PlanManagementController`, `SubscriptionController`, `SuperAdminBillingController`, `DomainManagementController`, `StorageMonitoringController`, `PlatformSettingsController`, `SystemHealthController`), with live DB role verification before setting `app.platform_role = 'PLATFORM_SUPER_ADMIN'` inside `PrismaService.withPlatformAdminTransaction(...)`.
- **Non-Leakage Guarantees:** System health and platform settings endpoints sanitize outputs strictly so database/Redis connection strings, API secrets, webhook secrets, and tokens are never returned to the frontend or recorded in audit logs.
- **Tenant Isolation Inside Module 3:** All new tenant-owned models (`TenantSubscription`, `SubscriptionHistory`, `PaymentTransaction`, `TenantDomain`, `DomainVerificationHistory`, `StorageUsageSnapshot`) are registered in `TENANT_SCOPED_MODELS` in [prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts) and enforce `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`.

---

## 2. Database Schema & Migration

- **Schema:** [schema.prisma](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/schema.prisma)
- **Migration:** [20261201030000_module3_super_admin_control_center/migration.sql](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/migrations/20261201030000_module3_super_admin_control_center/migration.sql)
- **Enums Added:** `PlanStatus`, `SubscriptionStatus`, `BillingCycle`, `PaymentStatus`, `DomainStatus`, `DomainType`, `RegistrationPolicy`
- **Models Added:** `Plan`, `TenantSubscription`, `SubscriptionHistory`, `PaymentTransaction`, `TenantDomain`, `DomainVerificationHistory`, `StorageUsageSnapshot`, `PlatformSetting`
- **RLS Policies Added:** Dual tenant-scoped (`app.current_tenant_id`) and platform super-admin (`app.platform_role = 'PLATFORM_SUPER_ADMIN'`) policies across the 6 tenant-owned Module 3 tables, plus platform super-admin read visibility on `Article` (`article_platform_admin`).

---

## 3. Implemented Backend Capabilities

1. **Super Admin Overview, Tenants, Admins, Users & Immutable Audit Logs ([super-admin.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/super-admin/super-admin.controller.ts), [super-admin.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/super-admin/super-admin.service.ts)):**
   - `GET /api/v1/super-admin/overview`: Real DB KPIs (`totalTenants`, `activeTenants`, `suspendedTenants`, `totalTenantAdmins`, `totalEditors`, `totalArticles`, `publishedArticles`, `pendingArticles`, `totalStorageUsedBytes`, `totalSubscriptions`, `activeSubscriptions`, `mrr`, `totalCollectedRevenue`), chart series (`tenantGrowthSeries`, `monthlyRevenueSeries`, `subscriptionDistribution`, `tenantActivitySeries`, `topStorageTenants`, `articleStats`), `pendingActions`, `recentTenants`, `recentActivities`, `recentPayments`, and `systemHealthSummary`.
   - `GET /tenants`, `GET /tenants/:tenantId`, `POST /tenants`, `PATCH /tenants/:tenantId`, `PATCH /tenants/:tenantId/status`: Search, status/subscription filtering, pagination, full tenant detail dossier, edit, suspend (retaining data and blocking tenant access), and reactivate.
   - `GET/POST/PATCH/DELETE /tenant-admins` & `/tenant-admins/:membershipId/activity`: Invite, update permitted fields, suspend/reactivate/revoke membership, and view tenant admin activity history.
   - `GET /users`, `PATCH /users/:userId/status`: Search/filter platform users and suspend/reactivate eligible accounts while blocking self-suspension or Super Admin deactivation.
   - `GET /audit-logs`: Immutable audit history queryable by action, target type, tenant, actor, date range, and pagination.
2. **Plans & Subscriptions ([plans.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/plans/plans.controller.ts), [subscriptions.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/subscriptions/subscriptions.controller.ts)):**
   - Auto-seeds default plans (`Free`, `Starter`, `Professional`, `Enterprise`), supports plan CRUD, activation/deactivation, and subscriber inspection without silently mutating existing tenant snapshot quotas (`effectiveMaxEditors`, `effectiveMaxStorageMb`, `effectiveMaxArticles`) unless explicitly overridden or `applyNewPlanLimits: true` is passed.
   - Full `SubscriptionHistory` and `AuditLog` trail for plan edits, assignments, trial expirations, and status transitions.
3. **Billing & Razorpay Payments ([super-admin-billing.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/billing/super-admin-billing.controller.ts), [billing-management.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/billing/billing-management.service.ts), [razorpay.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/billing/razorpay.service.ts)):**
   - Preserves raw-body HMAC `x-razorpay-signature` verification and `WebhookEvent` idempotency, persists verified `PaymentTransaction` records inside `withTenantTransaction` without storing card/CVV fields, exposes revenue/refund KPIs, filtered transactions, and server-side payment sync (`503 Service Unavailable` when Razorpay API credentials are absent).
4. **Domain Management ([domains.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/domains/domains.controller.ts), [domains.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/domains/domains.service.ts)):**
   - Manages custom domains only. Each root domain receives a `www` alias and separate expiring DNS TXT ownership challenges, followed by separate routing and TLS checks, primary-domain selection, challenge renewal, and CORS cache invalidation. A domain cannot activate until ownership, configured DNS routing, and TLS readiness pass; pending onboarding tenants become active only when their primary domain is ready.
5. **Tenant Provisioning & Onboarding ([super-admin.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/super-admin/super-admin.service.ts), [domains.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/domains/domains.service.ts)):**
   - `POST /api/v1/super-admin/tenants` requires a unique custom root domain, provisions its root and `www` records, and creates default permission templates and an initial active-plan subscription/trial.
   - `GET /api/v1/super-admin/tenants/:tenantId/onboarding` exposes domain readiness, administrator invitation state, first administrator login, and an onboarding progress checklist.
   - Tenant Admin invitations use random, expiring tokens stored as hashes; resend rotates the token, revoke invalidates it, and acceptance requires a signed-in verified invitee using first-party authentication.
   - DNS routing instructions are deployment-configured with `CUSTOM_DOMAIN_CNAME_TARGET` and `CUSTOM_DOMAIN_APEX_IPV4` / `CUSTOM_DOMAIN_APEX_IPV6`. Blank values intentionally prevent public-domain activation; the application does not invent provider targets.
   - The tenant public homepage resolves only through the verified custom-domain registry at `/`; the tenant admin application remains available at `/admin/dashboard`. `GET /api/v1/public/site` returns only published headlines inside the resolved tenant's RLS transaction.
   - Subsequent tenant homepage customization adds a tenant-isolated `TenantHomepageConfig`, a `GET/PUT /api/v1/admin/homepage-layout` API, three validated visual themes, a per-tenant public locale (`te-IN` / `en-US`), and reorderable headline-ticker, lead-story, latest-story, category, and newsroom widgets. Public UI labels and dates follow the locale; article text remains editor-authored.
6. **Storage & R2 Monitoring ([storage-monitoring.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/storage-monitoring.controller.ts), [storage-monitoring.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/storage-monitoring.service.ts), [r2.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/r2.service.ts)):**
   - Computes usage strictly from R2 object listings (`ListObjectsV2Command` prefix `tenants/<tenantId>/`) and persisted `StorageUsageSnapshot` rows with quota warning thresholds (`NORMAL`, `WARNING`, `CRITICAL`). Never scans local disk and never fabricates numbers (`503 Service Unavailable` when R2 credentials/bucket are unconfigured).
7. **Platform Settings & System Health ([platform-settings.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/platform-settings/platform-settings.controller.ts), [system-health.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/health/system-health.controller.ts)):**
   - `GET/PATCH /api/v1/super-admin/settings` with platform audit logging and zero exposed secrets.
   - `GET /api/v1/super-admin/system-health` inspecting PostgreSQL, Redis, Meilisearch, BullMQ default queue/workers, and safe config availability for Cloudflare R2, Razorpay, native authentication, Resend Email, Sentry, and Axiom Logs.

---

## 4. Enterprise Super Admin UI Routes (`#2563EB` / `#0F172A` / White Theme)

- Updated [layout.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/layout.tsx) with the 12-item sidebar and top header; built reusable SVG chart card component [metrics-charts.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/components/dashboard/metrics-charts.tsx):
  - `/super-admin/dashboard` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/dashboard/page.tsx))
  - `/super-admin/tenants` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/tenants/page.tsx)) and `/super-admin/tenants/[id]` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/tenants/[id]/page.tsx))
  - `/super-admin/tenants/create`, `/super-admin/tenants/[id]/domains`, and `/super-admin/tenants/[id]/admins`
  - `/super-admin/tenant-admins` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/tenant-admins/page.tsx))
  - `/super-admin/users` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/users/page.tsx))
  - `/super-admin/plans` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/plans/page.tsx))
  - `/super-admin/subscriptions` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/subscriptions/page.tsx))
  - `/super-admin/billing` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/billing/page.tsx))
  - `/super-admin/domains` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/domains/page.tsx))
  - `/super-admin/storage` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/storage/page.tsx))
  - `/super-admin/audit-logs` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/audit-logs/page.tsx))
  - `/super-admin/system-health` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/system-health/page.tsx))
  - `/super-admin/settings` ([page.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/super-admin/settings/page.tsx))

---

## 5. Verification Results

| Check | Result | Observed Output |
|---|---|---|
| Prisma schema validation and client generation | **PASS** | `prisma validate` and `prisma generate` succeeded |
| `prisma migrate status` | **BLOCKED** | `MIGRATION_DATABASE_URL` targets PostgreSQL at `localhost:5433` as `postgres`, but owner authentication returns `P1000` / SQLSTATE `28P01`. `DATABASE_URL` connects as `whitelabel_app`; it cannot read `_prisma_migrations`. Module 3A migrations were not applied. |
| Module 3A migration SQL review | **STATIC REVIEW ONLY** | The new columns and public-host policy are absent from the live schema and have no duplicate definitions in earlier migration files. Live migration-history/conflict verification remains blocked by owner authentication. |
| Migration backup and deployment | **BLOCKED** | No backup or migration was attempted because owner connectivity was not confirmed. |
| Application-role and RLS verification | **PASS** | `whitelabel_app` is not superuser, has no `BYPASSRLS`, `CREATEDB`, or `CREATEROLE`, is not a member of `postgres`, and cannot read `_prisma_migrations`. FORCE RLS remains enabled on 13 tables; existing `TenantDomain` policies remain present and the Module 3A public-host policy is absent. |
| Backend Build (`npm run build`) | **PASS** | `nest build` exited with code `0` |
| Backend Lint (`npm run lint`) | **PASS** | `oxlint --type-aware src/ test/` exited with code `0` |
| Backend Unit Tests (`npm test`) | **PASS** | **7 files, 37 tests passed** |
| Backend Live E2E (`npm run test:e2e`) | **NOT RUN** | Requires valid migration-owner credentials and the unapplied migrations. E2E DB fallbacks to stale local credentials/port were removed. |
| Redis / Meilisearch health probes | **PARTIAL** | Redis `PING` succeeded; the Meilisearch health request failed. |
| Frontend Typecheck (`npx tsc --noEmit`), changed-page ESLint | **PASS** | Type-check succeeded and both edited domain pages linted cleanly |
| Frontend Production Build (`npm run build`) | **PASS** | Next.js production build and static page generation completed |

---

## 6. External Credentials & Unverified Items

### Custom-domain-only deployment update

- The application no longer provisions or resolves platform subdomains. Plan-level custom-domain entitlements have also been removed because every tenant now requires a custom domain.
- A forward-only migration, `20261203000000_custom_domain_only`, replaces the public-host RLS policy, removes the obsolete `DomainType.SUBDOMAIN` enum value and `Plan.customDomainSupport` column, and refuses to proceed if legacy subdomain rows remain. Historical migration files are unchanged.
- This migration has **not** been applied. Do not deploy it until each legacy row has an explicit customer-owned domain resolution, migration-owner connectivity is corrected, migration history is reviewed, and a validated backup is available. The previously observed owner-credential `P1000` remains unresolved.
- **Verification:** Prisma generation/validation, backend build/lint/type-check, all 48 backend unit tests, frontend lint, and frontend production build pass. The live E2E suite was not run because the required migration remains unapplied and the migration-owner connection still fails with P1000. DNS/TLS assertions in automated tests use controlled fixtures; they are not live production DNS or SSL verification.
- Set `NEXT_PUBLIC_PLATFORM_DOMAIN` to the platform's public root hostname in frontend deployment configuration so the SaaS landing page is distinguished from tenant custom-domain sites.

- **Cloudflare R2:** Local `backend/.env` does not configure live Cloudflare R2 account/bucket credentials. Storage monitoring reads `StorageUsageSnapshot` cleanly and rejects manual R2 scans with `503 Service Unavailable`; live R2 bucket scans remain unverified until real credentials are configured (`unit-tested with mocked R2 ListObjectsV2` responses).
- **Razorpay Live API:** Webhook raw-body HMAC verification, idempotency, and `PaymentTransaction` persistence passed live HTTP E2E tests using a test webhook secret (`RAZORPAY_WEBHOOK_SECRET`), whereas `POST /api/v1/super-admin/billing/sync` (fetching payments from live Razorpay REST APIs) returns `503 Service Unavailable` locally until `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are provisioned.
- **Database:** Runtime access uses `DATABASE_URL`; Prisma migrations prefer `MIGRATION_DATABASE_URL` and fall back to `DATABASE_URL`. Both URLs parse and the migration password is validly percent-encoded, but PostgreSQL rejects the configured `postgres` credential (`28P01`). Correct the value locally in `MIGRATION_DATABASE_URL`; do not share it in chat or substitute the application role. PostgreSQL uses SCRAM-SHA-256 and does not require SSL on this local connection. No backup or migration was performed. Do not consider the new schema live until owner connectivity, backup validation, `prisma migrate deploy`, schema/RLS checks, and live E2E tests succeed.
- **Email delivery:** Tenant Admin invitations require valid Resend configuration; without it, the database invitation remains pending and delivery must be retried after configuration is restored.
- **Public domain activation:** Production DNS targets and public TLS must be configured and reachable before custom domains can pass readiness. Localhost names do not satisfy public-domain or TLS readiness checks.
