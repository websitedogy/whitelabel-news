# Role-Based Authentication, Tenant Admin Management, Editor Permissions & Redirection — Implementation Report

**Project:** `whitelabel-news`  
**Status:** Verified and Passing

---

## 1. Architecture Changes

- **Strictly Three Dashboard Types:**
  - `PLATFORM_SUPER_ADMIN` (`/super-admin/*`)
  - `TENANT_ADMIN` (`/admin/*`, backed by `TenantRole` `OWNER` / `ADMIN`)
  - `TENANT_EDITOR` (`/editor/*`, backed by `TenantRole` `EDITOR`)
  - Zero Normal User Dashboard or Reporter Dashboard routes were created.
- **Separation of Platform Roles vs. Tenant Membership Roles:**
  - `User.platformRole` (`NONE` | `PLATFORM_SUPER_ADMIN`) lives on the user identity record and is evaluated strictly by `@PlatformRoles(...)` in [clerk-auth.guard.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/clerk-auth.guard.ts).
  - `TenantMembership.role` is strictly tenant-scoped inside `TenantMembership`, governed by PostgreSQL `FORCE ROW LEVEL SECURITY` and `prisma.withTenantTransaction(...)`.
- **Signed Tenant Context Cookie & Zero Header Trust:**
  - Client-supplied `x-tenant-id`, `x-tenant-slug`, and `x-tenant-host` headers remain strictly rejected (`403 Forbidden`).
  - Central login selection (`POST /api/v1/auth/select-tenant`) validates membership in PostgreSQL and sets an HMAC-SHA256 signed `HttpOnly` cookie (`wl_tenant_ctx`) bound to `(tenantId, userId, exp)` via [tenant-context-token.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/tenant-context-token.ts).
  - `ClerkAuthGuard` re-verifies `Tenant.status === 'ACTIVE'` and active `TenantMembership` inside `withTenantTransaction` on every protected request.
- **Immediate Permission Cache Invalidation:**
  - Editor permissions are resolved from `MembershipPermission` rows and cached under tenant+membership-scoped Redis keys (`tenant:${tenantId}:perms:${membershipId}`) by [permission.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/permission.service.ts).
  - Any permission edit, template update, suspension, or revocation immediately deletes/invalidates the Redis cache entry.

---

## 2. Database Schema & Migration Details

- **Schema:** [schema.prisma](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/schema.prisma)
- **Migration:** [20261201020000_rbac_tenants_permissions_audit/migration.sql](file:///c:/Users/vamsh/Music/whitelabel-news/backend/prisma/migrations/20261201020000_rbac_tenants_permissions_audit/migration.sql)
- **Model & Enum Changes:**
  - Added enums `PlatformRole` (`NONE`, `PLATFORM_SUPER_ADMIN`), `UserStatus` (`ACTIVE`, `SUSPENDED`), `InvitationStatus` (`PENDING`, `ACCEPTED`, `REVOKED`, `EXPIRED`); extended `MembershipStatus` with `REVOKED`.
  - Extended `Tenant` (`organizationName`, `primaryDomain`, `contactEmail`), `User` (`platformRole`, `status`, `mobileNumber`, `suspendedAt`), and `TenantMembership` (`templateId`, `mobileNumber`, `invitedAt`, `acceptedAt`, `suspendedAt`, `revokedAt`).
  - Added normalized tables: `Permission`, `RoleTemplate`, `RoleTemplatePermission`, `MembershipPermission`, `Invitation`, and `AuditLog`.
- **PostgreSQL `FORCE ROW LEVEL SECURITY`:**
  - Enabled `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` on `RoleTemplate`, `RoleTemplatePermission`, `MembershipPermission`, `Invitation`, and `AuditLog` (alongside existing `Article` and `TenantMembership`).
  - Added `withUserDiscoveryTransaction` (self-only `SELECT` when `app.current_tenant_id` is unset) and `withPlatformAdminTransaction` (verifies `PLATFORM_SUPER_ADMIN` in DB before setting `app.platform_role`) in [prisma.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/prisma/prisma.service.ts).

---

## 3. Role Hierarchy & Login Redirect Matrix

```text
Platform Super Admin  ──(platformRole = PLATFORM_SUPER_ADMIN)──▶  Creates & manages Tenants / Tenant Admins
        │
Tenant Admin          ──(TenantMembership.role = OWNER | ADMIN)─▶ Creates Editors, manages Templates & Permissions
        │
Tenant Editor         ──(TenantMembership.role = EDITOR)────────▶ Accesses only assigned MembershipPermissions
```

| Backend Auth State (`GET /api/v1/auth/session-context`) | Resolved Dashboard Type | Redirect Target |
|---|---|---|
| Soft-deleted or `User.status === 'SUSPENDED'` | Denied (`403` / Unprovisioned) | `/access-denied` |
| `User.platformRole === 'PLATFORM_SUPER_ADMIN'` | `PLATFORM_SUPER_ADMIN` | `/super-admin/dashboard` |
| `0` active `OWNER` / `ADMIN` / `EDITOR` memberships | `UNPROVISIONED` | `/access-denied` |
| `1` active `OWNER` / `ADMIN` membership (active tenant) | `TENANT_ADMIN` | `/admin/dashboard` |
| `1` active `EDITOR` membership (active tenant) | `TENANT_EDITOR` | `/editor/dashboard` |
| `> 1` active memberships across tenants | `SELECT_TENANT` | `/select-tenant` -> verified `POST /auth/select-tenant` |

---

## 4. Editor Invitation Workflow

1. Tenant Admin submits **Create Editor** (`/admin/editors/create` -> `POST /api/v1/admin/editors`) with `fullName`, `email`, optional `mobileNumber`/`avatarUrl`, optional `templateId`, custom `permissions[]`, and initial status.
2. Backend validates Tenant Admin active membership and checks every requested permission against the 27-key `TENANT_PERMISSION_CATALOG` in [permission-catalog.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/permission-catalog.ts).
3. If `email` already exists in `User`, no duplicate `User` row is created and no cross-tenant memberships are exposed. Duplicate active/pending invites inside the same tenant return `409 Conflict`.
4. [invitation-delivery.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/invitation-delivery.service.ts) invokes Clerk invitation/lookup + Resend notification (no plain-text or temporary passwords generated).
5. `Invitation` is stored with `PENDING` status (and existing `User` membership stays `INVITED` until verified).
6. When the invited user completes Clerk email verification (`emailVerified === true`) on webhook `user.created`/`user.updated` or `/api/v1/auth/session-context`, [invitation-claim.service.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/invitation-claim.service.ts) activates `TenantMembership`, persists `MembershipPermission` rows, marks `Invitation` `ACCEPTED`, and logs `INVITATION_ACCEPTED`.

---

## 5. Permission Matrix & Role Templates

### Allowed Tenant Permission Catalog (27 Keys)
- **ARTICLE MANAGEMENT:** `articles.view`, `articles.create`, `articles.edit_own`, `articles.edit_all`, `articles.delete_own`, `articles.delete_all`
- **ARTICLE REVIEW:** `articles.review`, `articles.approve`, `articles.reject`
- **PUBLISHING:** `articles.publish`, `articles.schedule`, `articles.unpublish`
- **CATEGORY MANAGEMENT:** `categories.view`, `categories.create`, `categories.edit`, `categories.delete`
- **MEDIA MANAGEMENT:** `media.view`, `media.upload`, `media.edit`, `media.delete`
- **SEO MANAGEMENT:** `seo.view`, `seo.edit`
- **REPORTS:** `reports.view`, `reports.export`
- **EDITOR PROFILE:** `profile.view`, `profile.edit`
- **USER MANAGEMENT:** `editors.view`

### Default Per-Tenant Templates
`Content Writer`, `Content Editor`, `Senior Editor`, `Publishing Editor`, and `Custom Role` (seeded per tenant; backend authorization strictly checks persisted `MembershipPermission` rows).

---

## 6. Backend API Endpoints

- **Auth & Redirect ([auth.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/auth/auth.controller.ts)):** `GET /api/v1/auth/session-context`, `POST /api/v1/auth/select-tenant`, `POST /api/v1/auth/clear-tenant`, `GET/PATCH /api/v1/auth/me`, `POST /api/v1/auth/sync`, `GET /api/v1/auth/sessions`, `POST /api/v1/auth/sessions/:sessionId/revoke`
- **Super Admin ([super-admin.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/super-admin/super-admin.controller.ts)):** `@PlatformRoles('PLATFORM_SUPER_ADMIN')` on `GET /overview`, `GET/POST/PATCH /tenants`, `PATCH /tenants/:tenantId/status`, `GET/POST /tenant-admins`, `PATCH /tenant-admins/:membershipId/status`, `GET /users`, `GET /audit-logs`
- **Tenant Admin ([tenant-admin.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/tenant-admin/tenant-admin.controller.ts)):** `@RequireRoles('OWNER', 'ADMIN')` on `GET /overview`, `GET/POST /editors`, `GET/PATCH /editors/:id`, `PUT /editors/:id/permissions`, `PATCH /editors/:id/status`, `GET /permissions/catalog`, `GET/POST/PATCH /roles`, `GET /activity-logs`, `GET/PATCH /settings`, `GET /articles`
- **Editor ([editor.controller.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/src/editor/editor.controller.ts)):** `@RequireRoles('OWNER', 'ADMIN', 'EDITOR')` + `@RequirePermissions(...)` on `GET /context`, `GET/POST/PATCH/DELETE /articles`, `POST /articles/:id/(review|approve|reject|publish)`, `GET /media`, `GET /categories`, `GET /seo`, `GET /reports`

---

## 7. Frontend Routes

- Auth & Resolution: `/login`, `/signup`, `/verify-email`, `/forgot-password`, `/auth/redirect`, `/select-tenant`, `/access-denied`, `/profile`
- Platform Super Admin: `/super-admin/dashboard`, `/super-admin/tenants`, `/super-admin/tenant-admins`, `/super-admin/users`, `/super-admin/audit-logs`
- Tenant Admin: `/admin/dashboard`, `/admin/editors`, `/admin/editors/create`, `/admin/editors/[id]`, `/admin/roles`, `/admin/permissions`, `/admin/articles`, `/admin/categories`, `/admin/media`, `/admin/seo`, `/admin/settings`, `/admin/activity-logs`
- Tenant Editor (single shared permission-aware dashboard): `/editor/dashboard`, `/editor/articles`, `/editor/articles/create`, `/editor/articles/[id]`, `/editor/media`

---

## 8. Build, Lint, Security & E2E Test Results

| Verification Check | Result | Observed Details |
|---|---|---|
| `npx prisma migrate status` | **PASS** | 4 migrations applied (`20261201020000_rbac_tenants_permissions_audit`), `Database schema is up to date!`. |
| Backend Build (`nest build`) | **PASS** | Compiled cleanly with 0 errors. |
| Backend Lint (`oxlint --type-aware src/ test/`) | **PASS** | `Found 0 warnings and 0 errors` across 81 files (`111` rules). |
| Backend Unit & Security Tests (`vitest run`) | **PASS** | **5 / 5 files, 31 / 31 tests passed** (`app.controller`, `rbac-permissions`, `module1-auth`, `stage0-security`, `stage1-hardening`). |
| Backend Live E2E Tests (`vitest run --config ./vitest.config.e2e.ts`) | **PASS** | **7 / 7 files, 24 / 24 tests passed** against live PostgreSQL 16 (5435), Redis 8.10 (6379), Meilisearch v1.12.8 (7700), including [rbac-tenants-permissions.e2e-spec.ts](file:///c:/Users/vamsh/Music/whitelabel-news/backend/test/rbac-tenants-permissions.e2e-spec.ts). |
| Frontend Unit Tests (`node --test tests/auth-validation.test.mjs`) | **PASS** | **7 / 7 tests passed** (validation, redirect safety, role redirection, permission checks). |
| Frontend TypeScript (`tsc --noEmit`) & ESLint (`eslint`) | **PASS** | 0 type errors, 0 lint errors. |
| Frontend Production Build (`next build --turbopack`) | **PASS** | Built all 33 App Router routes + `Middleware` (`170 kB`). |

---

## 9. Remaining Limitations

- At the time of this Module 2 report, Tenant Admin `Categories`, `Media Library`, and `SEO` pages and Editor `Media`/`Categories`/`SEO`/`Reports` endpoints were foundation views/API gates. Subsequent work added tenant-scoped rich-text article publishing, categories, tags, and SEO fields; media R2 upload UI and subscription/billing management remain separate work.
- Automated E2E tests verify backend Clerk JWT verification, Svix webhooks, cookies, Redis cache invalidation, and PostgreSQL RLS with overridden `ClerkService.verifySessionToken` test claims rather than an interactive headless browser against live Clerk hosted UI.
- At least one initial `PLATFORM_SUPER_ADMIN` user must exist in the database (`platformRole = 'PLATFORM_SUPER_ADMIN'`) via controlled seed/SQL rather than self-registration.
