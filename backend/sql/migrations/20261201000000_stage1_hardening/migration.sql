-- CreateEnum
CREATE TYPE "WebhookEventStatus" AS ENUM ('PROCESSING', 'PROCESSED', 'FAILED');

-- AlterTable Tenant: domain verification expiry and revalidation timestamps
ALTER TABLE "Tenant"
  ADD COLUMN "customDomainExpiresAt" TIMESTAMP(3),
  ADD COLUMN "customDomainLastCheckedAt" TIMESTAMP(3);

DROP INDEX "Tenant_customDomain_customDomainVerifiedAt_idx";
CREATE INDEX "Tenant_customDomain_customDomainVerifiedAt_customDomainExpi_idx"
  ON "Tenant"("customDomain", "customDomainVerifiedAt", "customDomainExpiresAt");

-- CreateTable WebhookEvent: idempotent webhook deduplication
CREATE TABLE "WebhookEvent" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "status" "WebhookEventStatus" NOT NULL DEFAULT 'PROCESSED',
    "tenantId" TEXT,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebhookEvent_provider_eventId_key" ON "WebhookEvent"("provider", "eventId");
CREATE INDEX "WebhookEvent_tenantId_idx" ON "WebhookEvent"("tenantId");
