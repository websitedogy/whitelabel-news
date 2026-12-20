ALTER TABLE "Tenant"
  ADD COLUMN "contactPersonName" TEXT,
  ADD COLUMN "contactPhone" TEXT,
  ADD COLUMN "logoUrl" TEXT,
  ADD COLUMN "description" TEXT,
  ADD COLUMN "firstAdminLoginAt" TIMESTAMP(3);

ALTER TABLE "TenantDomain"
  ADD COLUMN "isPrimaryOnActivation" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "routingMethod" TEXT NOT NULL DEFAULT 'CNAME',
  ADD COLUMN "routingStatus" TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "challengeExpiresAt" TIMESTAMP(3);

UPDATE "TenantDomain"
SET "routingStatus" = 'READY',
    "sslStatus" = 'PLATFORM_MANAGED'
WHERE "type" = 'SUBDOMAIN'
  AND "status" = 'ACTIVE'
  AND "verificationStatus" = 'VERIFIED';

UPDATE "TenantDomain"
SET "dnsTxtToken" = NULL
WHERE "status" = 'ACTIVE'
  AND "verificationStatus" = 'VERIFIED';

CREATE POLICY "tenant_domain_public_host_resolution" ON "TenantDomain"
  FOR SELECT
  USING (
    "status" = 'ACTIVE'
    AND "verificationStatus" = 'VERIFIED'
    AND "routingStatus" = 'READY'
    AND (
      (
        "type" = 'CUSTOM'
        AND "sslStatus" = 'ACTIVE'
        AND "expiresAt" IS NOT NULL
        AND "expiresAt" > CURRENT_TIMESTAMP
      )
      OR (
        "type" = 'SUBDOMAIN'
        AND "sslStatus" IN ('ACTIVE', 'PLATFORM_MANAGED', 'LOCAL_DEVELOPMENT')
      )
    )
    AND EXISTS (
      SELECT 1 FROM "Tenant"
      WHERE "Tenant"."id" = "TenantDomain"."tenantId"
        AND "Tenant"."status" = 'ACTIVE'
    )
  );
