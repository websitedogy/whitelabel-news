# Native Authentication Architecture

**Status:** Implemented; deployment verification pending  
**Scope:** First-party credentials, email verification, password reset, sessions, profile management, and tenant authorization

## 1. Authentication Flow

- The backend owns account credentials and session state. Passwords are hashed with Node.js `scrypt`; access tokens are short-lived HMAC-signed tokens, and opaque refresh tokens are stored only as SHA-256 hashes.
- Refresh tokens are HttpOnly, SameSite=Lax cookies scoped to `/api/v1/auth`. Refresh requests rotate the token while keeping the session's absolute expiry; access tokens are held in frontend memory and restored from the cookie on page load.
- `AUTH_ACCESS_TOKEN_SECRET` signs access tokens. `AUTH_TOKEN_SECRET` signs email verification and reset codes. Configure both as distinct, high-entropy secrets in production.
- New accounts verify email with a short-lived, single-use code. Password reset uses the same email delivery service and revokes existing sessions. Codes are HMAC-hashed, expire after 15 minutes, and allow at most five attempts.
- Existing user, tenant, membership, and role records are retained. Because the former identity provider's password hashes are not exportable, existing users must use Forgot password to set a first-party password.

## 2. Authorization and Tenant Isolation

- The global `AuthGuard` validates the signed bearer token and active database session, rejects suspended or deleted users, and resolves tenant membership and permissions from PostgreSQL.
- `@UserScopeOnly()` protects account/profile/session endpoints from tenant-scoped authorization requirements. `@PlatformRoles(...)`, `@RequireRoles(...)`, and permission decorators continue to enforce platform and tenant roles.
- Tenant selection remains database-owned. A signed HttpOnly tenant-context cookie pins the selected tenant; user-controlled tenant headers are rejected.
- Email invitations are stored in the application database and delivered through Resend. The invitee creates an account using the invited email address; verified accounts claim matching pending invitations.

## 3. Application Configuration and Migration

- The frontend uses the first-party auth provider in [native-auth.tsx](../../frontend/src/lib/native-auth.tsx) and calls the versioned authentication endpoints under `/api/v1/auth`.
- Configure `AUTH_ACCESS_TOKEN_SECRET`, `AUTH_TOKEN_SECRET`, `TENANT_CONTEXT_SECRET`, `FRONTEND_URL`, and `RESEND_API_KEY` in deployment environments. Email-based registration, verification, resets, and invitations require a working Resend configuration.
- Migration `20261201230000_remove_clerk_native_auth` adds password/session/token storage and removes provider identifiers without deleting user, tenant, membership, or role records.
- The database migration and live login flow still require validation against a database with working credentials. The local PostgreSQL connection currently fails authentication.
