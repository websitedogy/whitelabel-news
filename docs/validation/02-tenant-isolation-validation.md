# 02 — Complete 3-Tenant Isolation Validation

**Test Suite:** [stage2-validation.e2e-spec.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/test/stage2-validation.e2e-spec.ts) (plus [rls-postgres.e2e-spec.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/test/rls-postgres.e2e-spec.ts), [infra-isolation.e2e-spec.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/test/infra-isolation.e2e-spec.ts), [stage0-security.spec.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/stage0-security.spec.ts))

---

## 1. Three-Tenant Matrix (`Tenant A`, `Tenant B`, `Tenant C`)

| Layer | Validation Executed Across A, B, and C | Observed Result |
|---|---|---|
| **PostgreSQL RLS (`whitelabel_app`)** | Tenants A, B, C created separate `Article` rows via `prisma.forTenant(id)`. Unscoped reads return `0` rows; raw `UPDATE` inside Tenant C targeting Tenants A & B updated `0` rows; cross-tenant `INSERT` rejected with PostgreSQL RLS violation. | **PASS (Live)** |
| **Prisma `forTenant` / `withTenantTransaction`** | Cross-tenant `findMany({ where: { tenantId: tenantB } })` under Tenant A and `create({ data: { tenantId: tenantC } })` under Tenant B threw `ForbiddenException`. | **PASS (Live)** |
| **Redis Tenant Keys** | `setForTenant` stored `a-top`, `b-top`, `c-top`. `invalidateTenantNamespace(tenantA, 'feed')` cleared only Tenant A (`null`), leaving Tenant B (`b-top`) and Tenant C (`c-top`) intact. | **PASS (Live)** |
| **BullMQ Tenant Context** | Authorized job for Tenant A succeeded; tampered job for Tenant B initiated by Tenant A's user (`userA`) failed immediately on attempt 1 with `UnrecoverableError` (zero retries). | **PASS (Live)** |
| **Meilisearch Tenant Filters** | Indexed `Global Summit` documents for Tenants A, B, and C. `searchForTenant` returned strictly `[docA]`, `[docB]`, and `[docC]` respectively; `deleteDocumentForTenant` by Tenant A on Tenant C's document threw `ForbiddenException`. | **PASS (Live)** |
| **Cloudflare R2 Object Prefixes** | `buildTenantObjectKey` prefixed keys as `tenants/{tenantId}/media/cover.webp`; `assertTenantKeyOwnership` threw `ForbiddenException` across `(C->A)`, `(A->B)`, and path traversal attempts. | **PASS (Local)** |
| **Custom Domain Mapping & Expiry** | Tenant A (`customDomainVerifiedAt != null`, non-expired) resolved & allowed; Tenant B (verified but expired `customDomainExpiresAt < NOW()`) rejected; Tenant C (`customDomainVerifiedAt = null`) rejected. | **PASS (Live)** |
| **Dynamic CORS** | `OPTIONS /api/v1/health/live` returned `access-control-allow-origin` only for Tenant A's verified domain and omitted header for Tenant B (expired), Tenant C (unverified), and unknown origins. | **PASS (Live)** |
