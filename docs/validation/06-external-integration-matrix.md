# 06 — External Integration Readiness Matrix

**Audit Policy:** Integrations are classified strictly based on observed configuration and test evidence in this workspace. No external cloud calls were fabricated.

---

| Integration | Classification | What Is Verified | What Remains Unverified / Pending |
|---|---|---|---|
| **Meilisearch** | **Live verified** | Local Meilisearch `v1.12.8` (`127.0.0.1:7700`) verified live: `/health` (`available`), master-key auth rejection on bad key, `primaryKey: 'id'`, 3-tenant indexing, mandatory `tenantId` filter isolation, and cross-tenant delete rejection (`infra-isolation.e2e-spec.ts`, `stage2-validation.e2e-spec.ts`). | Production managed Meilisearch cluster & TLS/cloud API keys. |
| **Native authentication** | **Locally verified** | First-party password hashing, access-token verification, refresh-token hashing, email-code hashing, and RBAC/session guard unit tests pass. Frontend and backend builds pass. | End-to-end login, email delivery, and migration execution require a database with working credentials and a configured Resend account. |
| **Cloudflare R2** | **Locally verified** | `R2Service` tenant prefixing (`tenants/{tenantId}/...`), path-traversal blocking, cross-tenant key ownership checks, and MIME allowlists verified in `stage0-security.spec.ts` and `stage2-validation.e2e-spec.ts`. | Live S3 presigned PUT/GET/DELETE against a real Cloudflare R2 bucket (`R2_*` credentials unset). |
| **Razorpay** | **Locally verified** | `rawBody: true`, `POST /api/v1/webhooks/razorpay` HMAC-SHA256 verification, and PostgreSQL `WebhookEvent` replay deduplication verified live locally (`stage1-hardening.e2e-spec.ts`). | Live Razorpay Subscriptions & Customer Portal API calls (`RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` unset). |
| **Sentry** | **Locally verified** | `@sentry/nextjs` client/server/edge hooks and `@sentry/nestjs` `instrument.ts` + `SafeExceptionFilter` (`Sentry.captureException`) verified in builds and unit tests (`stage1-hardening.spec.ts`). | Event delivery to a live Sentry project (`SENTRY_DSN` unset). |
| **Axiom** | **Locally verified** | `AxiomLoggerService` `onError` handler and `onModuleDestroy()` `flush()` verified during standalone `SIGTERM` shutdown tests. | Live dataset log ingestion to Axiom Cloud (`AXIOM_TOKEN` unset). |
| **PostHog** | **Locally verified** | Browser `initPostHog` guarded cleanly in `Providers` and bundled cleanly in Next.js production build. | Live event/group telemetry to PostHog (`NEXT_PUBLIC_POSTHOG_KEY` unset; tenant group identification `M-03` pending). |
| **Cloudflare Images** | **Not configured** | `CloudflareImagesService` and `getCloudflareImageUrl` + `next.config.ts` `imagedelivery.net` remote pattern exist in code. | No `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_IMAGES_API_TOKEN`, or `CLOUDFLARE_IMAGES_ACCOUNT_HASH` configured; untested live. |
| **Resend** | **Not configured** | `ResendService` client wrapper exists in `EmailModule`. | No `RESEND_API_KEY`, templates, BullMQ `email` queue (`M-06`), or live delivery tested. |
