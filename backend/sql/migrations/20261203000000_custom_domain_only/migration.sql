BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "TenantDomain"
    WHERE "type"::TEXT = 'SUBDOMAIN'
  ) THEN
    RAISE EXCEPTION
      'Custom-domain-only migration blocked: resolve every legacy SUBDOMAIN TenantDomain record to a verified customer-owned domain before retrying.';
  END IF;
END $$;

DROP POLICY IF EXISTS "tenant_domain_public_host_resolution" ON "TenantDomain";

UPDATE "Plan"
SET "features" = array_replace(
  "features",
  'Subdomain portal',
  'Custom domain website'
)
WHERE 'Subdomain portal' = ANY("features");

ALTER TABLE "Plan" DROP COLUMN IF EXISTS "customDomainSupport";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'DomainType'
      AND e.enumlabel = 'SUBDOMAIN'
  ) THEN
    CREATE TYPE "DomainType_custom_only" AS ENUM ('CUSTOM');
    ALTER TABLE "TenantDomain" ALTER COLUMN "type" DROP DEFAULT;
    ALTER TABLE "TenantDomain"
      ALTER COLUMN "type" TYPE "DomainType_custom_only"
      USING "type"::TEXT::"DomainType_custom_only";
    DROP TYPE "DomainType";
    ALTER TYPE "DomainType_custom_only" RENAME TO "DomainType";
    ALTER TABLE "TenantDomain" ALTER COLUMN "type" SET DEFAULT 'CUSTOM';
  END IF;
END $$;

CREATE POLICY "tenant_domain_public_host_resolution" ON "TenantDomain"
  FOR SELECT
  USING (
    "type" = 'CUSTOM'
    AND "status" = 'ACTIVE'
    AND "verificationStatus" = 'VERIFIED'
    AND "routingStatus" = 'READY'
    AND "sslStatus" = 'ACTIVE'
    AND "expiresAt" IS NOT NULL
    AND "expiresAt" > CURRENT_TIMESTAMP
    AND EXISTS (
      SELECT 1 FROM "Tenant"
      WHERE "Tenant"."id" = "TenantDomain"."tenantId"
        AND "Tenant"."status" = 'ACTIVE'
    )
  );

COMMIT;
