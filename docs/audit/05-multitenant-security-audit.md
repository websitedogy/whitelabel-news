# 05 — Multi-Tenant Security Audit

**Focus:** Clerk integration, tenant resolution, cross-tenant isolation across DB, cache, search, storage, queues, webhooks, and custom domains.

---

## 1. Security Control Assessment Matrix

| Security Requirement | Current State | Verdict |
|---|---|---|
| Never trust frontend-supplied `tenantId` / `tenantSlug` | `TenantMiddleware` reads `x-tenant-slug` & `x-tenant-host` **before** `Host` header; `frontend/src/lib/api-client.ts` sends `x-tenant-slug` from client Zustand state. | **FAIL (Critical)** |
| Verify user membership before tenant access | `ClerkAuthGuard` checks JWT signature only; `request.auth.orgId` is never compared against `request.tenant.clerkOrgId`; no DB `TenantMembership` table exists. | **FAIL (Critical)** |
| Enforce tenant ownership in database queries | No Prisma `$extends` tenant filter, no PostgreSQL RLS, no tenant-owned models yet. | **FAIL (Critical)** |
| Check background jobs for tenant context | `DefaultProcessor` & `QueuesModule` have no `tenantId` payload validation or tenant context propagation. | **MISSING (High)** |
| Check Redis cache keys for tenant isolation | `RedisService` exposes raw `ioredis` client with no `tenant:{tenantId}:` key builder or enforcement. | **MISSING (Medium)** |
| Check Meilisearch filters for tenant isolation | `MeilisearchService` exposes raw client with no `filterableAttributes: ['tenantId']` or forced filter wrapper. | **MISSING (High)** |
| Verify webhook signatures | `RazorpayService.verifyWebhookSignature` calls `Razorpay.validateWebhookSignature`, **but** `rawBody: true` is disabled in `main.ts` and no webhook controller exists; Clerk/Resend webhook verification is absent. | **PARTIAL (High)** |
| Verify custom domain ownership | `Tenant.customDomain` exists with no DNS TXT/CNAME verification state or edge SSL validation. | **MISSING (High)** |
| Prevent cross-tenant access | No `TenantGuard`, no global `APP_GUARD`, and `TenantMiddleware` passes unverified tenants through. | **FAIL (Critical)** |

---

## 2. Critical & High Multi-Tenant Findings

### 2.1 Tenant Spoofing via Client-Supplied `x-tenant-slug` and `x-tenant-host` Headers
- **Severity:** Critical
- **Location:** [tenant.middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/tenant.middleware.ts#L28-L35), [api-client.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/api-client.ts#L16-L24)
- **Problem:** `TenantMiddleware` prioritizes `req.header('x-tenant-slug')` and `req.header('x-tenant-host')` directly from the incoming HTTP request. Any external attacker hitting the NestJS API (e.g., `curl -H "x-tenant-slug: target-publisher"`) can impersonate any tenant regardless of the actual `Host` or authenticated session.
- **Business Impact:** Complete cross-tenant boundary bypass for any endpoint relying on `@CurrentTenant()`.
- **Recommended Solution:**
  1. For **authenticated admin/CMS APIs**: derive tenant strictly from verified Clerk `orgId` (`payload.org_id`) or server-verified membership lookup in PostgreSQL — **never** from a client header.
  2. For **public reader storefront APIs**: resolve tenant from the verified `Host` header (set by trusted reverse proxy / Cloudflare, stripping untrusted `x-tenant-*` headers at the edge) or via an HMAC-signed internal proxy header between Next.js server and NestJS.
- **Verification Method:** Send `x-tenant-slug: tenant-b` with a token/host for `tenant-a` and assert `403 Forbidden` or that `tenant-b` context is never resolved.

### 2.2 Clerk Auth Guard Does Not Enforce Membership, Tenant Binding, or `authorizedParties`
- **Severity:** Critical
- **Location:** [clerk-auth.guard.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/clerk-auth.guard.ts#L15-L37), [clerk.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/clerk.service.ts#L27-L35)
- **Problem:**
  1. `ClerkAuthGuard` verifies the JWT signature and assigns `request.auth = { userId, orgId, orgRole }`, **but never verifies** that `request.auth.orgId === request.tenant.clerkOrgId` or that `userId` belongs to `request.tenant` in PostgreSQL.
  2. `ClerkAuthGuard` is not registered globally (`APP_GUARD`) and is not applied to any route yet.
  3. `verifyToken` does not pass `authorizedParties` (`azp` claim validation) or `audience`.
- **Business Impact:** Any valid Clerk user from Tenant A can access Tenant B's authenticated endpoints if Tenant B's `x-tenant-slug` is supplied or inferred.
- **Recommended Solution:**
  1. Enforce a global `ClerkAuthGuard` (with explicit `@Public()` metadata opt-out for public reader endpoints and webhooks).
  2. Add a `TenantMembershipGuard` verifying `request.auth.userId` + `request.tenant.id` (matching `clerkOrgId` and/or DB `TenantMembership` with active status).
  3. Configure `authorizedParties` in `ClerkService.verifySessionToken`.
- **Verification Method:** Integration test with User A (org A) calling an authenticated endpoint under Tenant B context -> must return `403 Forbidden`.

### 2.3 Unverified Custom Domain Takeover Risk
- **Severity:** High
- **Location:** [tenant.middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/tenant.middleware.ts#L45-L49), [schema.prisma](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/schema.prisma#L14)
- **Problem:** `TenantMiddleware` queries `{ customDomain: hostname }` without checking a `domainVerifiedAt` / `domainStatus === 'VERIFIED'` field. If a malicious tenant registers another customer's domain (or a CNAME pointing to the platform) before DNS ownership verification, traffic could be routed to the wrong tenant.
- **Recommended Solution:** Add `customDomainVerifiedAt DateTime?` and `domainVerificationToken String?` to `Tenant` (or a dedicated `TenantDomain` table), require DNS TXT verification + Cloudflare Custom Hostnames (`Cloudflare for SaaS`) validation before activating routing, and filter `TenantMiddleware` queries by `customDomainVerifiedAt: { not: null }`.
- **Verification Method:** Attempt domain resolution for an unverified `customDomain` and confirm `404` / unmapped tenant behavior.

### 2.4 Missing Tenant Isolation in Meilisearch, R2, Redis, and BullMQ
- **Severity:** Critical (cross-cutting)
- **Locations:** [meilisearch.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/search/meilisearch.service.ts), [r2.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/storage/r2.service.ts), [redis.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/redis/redis.service.ts), [queues.module.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/queues/queues.module.ts)
- **Problem:** All four services expose raw clients without mandatory `tenantId` scoping wrappers:
  - Meilisearch lacks `filterableAttributes: ['tenantId']` and forced `filter: "tenantId = '...'"` injection (or Clerk/Meilisearch tenant tokens).
  - R2 presigned URLs accept arbitrary `key` strings without enforcing `tenants/${tenantId}/...` prefixes.
  - Redis accepts arbitrary keys without `tenant:${tenantId}:...` prefixing.
  - BullMQ jobs have no typed `TenantJobPayload { tenantId: string; ... }` contract or worker-side validation.
- **Recommended Solution:** Replace direct raw client usage in feature modules with tenant-scoped service methods that require `tenantId` as a first parameter and assert non-empty ownership before executing.
