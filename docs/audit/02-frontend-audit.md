# 02 — Frontend Architecture Audit

**Application:** `frontend/` (`Next.js 15.5.29`, React `~19.1.4`, TypeScript `^5`, Tailwind CSS v4)

---

## 1. Inventory of Implemented Modules

| Area | Files | Current State |
|---|---|---|
| Framework & Build | [package.json](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/package.json), [next.config.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/next.config.ts), [tsconfig.json](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/tsconfig.json) | `next build --turbopack`, `tsc --noEmit`, and `eslint` pass. `imagedelivery.net` is configured in `images.remotePatterns`. |
| Styling & UI | [globals.css](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/globals.css), [components.json](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/components.json), [button.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/components/ui/button.tsx) | Tailwind v4 + Shadcn/UI (`base-nova`, `@base-ui/react`) + `next-themes` (`ThemeProvider` with `attribute="class"`). |
| Auth & Multi-Tenancy | [layout.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/layout.tsx), [middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/middleware.ts), [api-client.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/api-client.ts) | `ClerkProvider` conditionally wraps app if `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is set; middleware injects `x-tenant-host` and `x-tenant-slug`. |
| Data & State | [providers.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/components/providers.tsx), [query-client.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/query-client.ts), [use-app-store.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/stores/use-app-store.ts) | TanStack Query `QueryClient` (`staleTime: 60s`, `retry: 1`) and Zustand store (`tenantSlug`, `sidebarOpen`). |
| Rich Editor & Table | [rich-text-editor.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/components/editor/rich-text-editor.tsx), [data-table.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/components/ui/data-table.tsx) | TipTap v3 wrapper (`StarterKit`, `Placeholder`, `Link`, `Image`) and TanStack Table v9 (`useTable`) generic component. |
| Observability & Media | [posthog.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/posthog.ts), [cloudflare-images.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/cloudflare-images.ts), [instrumentation.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/instrumentation.ts), [instrumentation-client.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/instrumentation-client.ts), [sentry.server.config.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/sentry.server.config.ts), [sentry.edge.config.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/sentry.edge.config.ts) | Client/server/edge Sentry hooks and browser PostHog init (guarded on env vars). |

---

## 2. Detailed Architectural & Security Findings

### 2.1 Client-Controlled `x-tenant-slug` in `apiFetch` & Zustand Store
- **Severity:** Critical  
- **Location:** [api-client.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/api-client.ts#L16-L24), [use-app-store.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/stores/use-app-store.ts#L1-L20)
- **Analysis:** `apiFetch` accepts `tenantSlug` from caller/client state and attaches `x-tenant-slug`. Additionally, `apiFetch` does not inject the Clerk Bearer session token (`getToken()`) and relies on client-provided tenant hints.
- **Risk:** Encourages an insecure client-trust pattern. If the backend accepts `x-tenant-slug` (which it currently does), a browser user can tamper with the header to target another tenant.

### 2.2 Middleware Does Not Resolve Custom Domains or Protect Admin Routes
- **Severity:** High  
- **Location:** [middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/middleware.ts#L4-L53)
- **Analysis:**
  1. `extractTenantSlug` only splits `hostname.split('.')` when `parts.length >= 3 && parts[0] !== 'www'`. White-label custom domains (e.g., `dailynews.com` or `news.example.co.uk`) fail to resolve cleanly (`.co.uk` has 3 parts!).
  2. `clerkMiddleware` passes all routes through (`_auth` is ignored); there is no `createRouteMatcher` protecting `/dashboard(.*)` / `/admin(.*)`.
  3. Forwarding `x-tenant-host` and `x-tenant-slug` via `NextResponse.next({ request: { headers } })` only affects Next.js SSR internal request headers, **not** direct browser-to-NestJS API calls, and if spoofed by an attacker directly hitting Next.js, incoming `x-tenant-slug` headers are not stripped before `requestHeaders.set(...)`.
- **Recommendation:** Strip untrusted incoming `x-tenant-*` headers unconditionally in `middleware.ts`, resolve tenant via full `Host` (including custom domains and public suffix awareness), and protect admin/editor routes with `auth.protect()`.

### 2.3 Silent Auth Bypass When Clerk Keys Are Unset
- **Severity:** High  
- **Location:** [middleware.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/middleware.ts#L31-L45), [layout.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/app/layout.tsx#L25-L37)
- **Analysis:** Both `middleware.ts` and `layout.tsx` skip Clerk completely when `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` or `CLERK_SECRET_KEY` is missing. While useful during empty scaffolding, if deployed without env validation, authentication silently disables rather than failing closed.
- **Recommendation:** Add startup env validation (e.g., `t3-env` or Zod schema in `src/env.ts`) that fails production builds/startup if Clerk keys are missing when `NODE_ENV === 'production'`.

### 2.4 Missing `@tailwindcss/typography` & Raw HTML XSS Exposure in TipTap
- **Severity:** Medium  
- **Location:** [rich-text-editor.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/components/editor/rich-text-editor.tsx#L38-L44), [package.json](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/package.json)
- **Analysis:** `RichTextEditor` uses `className="prose dark:prose-invert max-w-none"`, but `@tailwindcss/typography` is not installed (`@plugin "@tailwindcss/typography"` is absent in `globals.css`). Moreover, `onUpdate` emits raw `instance.getHTML()` without a canonical TipTap JSON (`getJSON()`) schema or HTML sanitizer (`DOMPurify` / `sanitize-html`).
- **Recommendation:** Install `@tailwindcss/typography`, store TipTap ProseMirror JSON on the backend, and sanitize any HTML before rendering public news articles.

### 2.5 Missing Client Auth Token Attachment & Error Boundary / PostHog Context
- **Severity:** Medium  
- **Location:** [api-client.ts](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/lib/api-client.ts), [providers.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/components/providers.tsx)
- **Analysis:**
  - `apiFetch` parses `response.json()` unconditionally on `response.ok` (fails on `204 No Content` or non-JSON responses) and omits `Authorization: Bearer <token>`.
  - `providers.tsx` initializes PostHog without tenant/user group properties (`posthog.group('tenant', ...)`) and lacks a React `ErrorBoundary` / `global-error.tsx` calling `Sentry.captureException`.
  - `DataTable` in [data-table.tsx](file:///c:/Users/vamsh/Music/whitelabel-news/frontend/src/components/ui/data-table.tsx) initializes empty `tableFeatures({})` — sorting, filtering, and server-side pagination features are not yet wired.
