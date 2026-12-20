ALTER TABLE "Plan"
  ADD COLUMN "allowedAdPlacements" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD CONSTRAINT "Plan_allowedAdPlacements_check"
    CHECK ("allowedAdPlacements" <@ ARRAY[
      'header', 'below-navigation', 'homepage-banner', 'sidebar',
      'in-article', 'between-articles', 'footer', 'mobile'
    ]::TEXT[]);

UPDATE "Plan"
SET "allowedAdPlacements" = CASE
  WHEN slug = 'starter' THEN ARRAY['homepage-banner', 'footer']
  WHEN slug = 'professional' THEN ARRAY[
    'header', 'below-navigation', 'homepage-banner', 'sidebar',
    'in-article', 'footer', 'mobile'
  ]
  WHEN slug = 'enterprise' THEN ARRAY[
    'header', 'below-navigation', 'homepage-banner', 'sidebar',
    'in-article', 'between-articles', 'footer', 'mobile'
  ]
  ELSE ARRAY[]::TEXT[]
END;

CREATE TABLE "TenantAdPolicy" (
  "tenantId" TEXT NOT NULL,
  "allowedPlacements" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "updatedBy" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TenantAdPolicy_pkey" PRIMARY KEY ("tenantId"),
  CONSTRAINT "TenantAdPolicy_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TenantAdPolicy_allowedPlacements_check"
    CHECK ("allowedPlacements" <@ ARRAY[
      'header', 'below-navigation', 'homepage-banner', 'sidebar',
      'in-article', 'between-articles', 'footer', 'mobile'
    ]::TEXT[]),
  CONSTRAINT "TenantAdPolicy_updatedBy_fkey"
    FOREIGN KEY ("updatedBy") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

ALTER TABLE "TenantAdPolicy" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantAdPolicy" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_ad_policy_tenant_isolation" ON "TenantAdPolicy"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
CREATE POLICY "tenant_ad_policy_platform_admin" ON "TenantAdPolicy"
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN')
  WITH CHECK (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

CREATE TABLE "TenantAdEvent" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
  "tenantId" TEXT NOT NULL,
  "slotId" TEXT NOT NULL,
  "placement" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TenantAdEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TenantAdEvent_placement_check" CHECK ("placement" IN (
    'header', 'below-navigation', 'homepage-banner', 'sidebar',
    'in-article', 'between-articles', 'footer', 'mobile'
  )),
  CONSTRAINT "TenantAdEvent_eventType_check"
    CHECK ("eventType" IN ('IMPRESSION', 'CLICK')),
  CONSTRAINT "TenantAdEvent_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "TenantAdEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantAdEvent" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_ad_event_isolation" ON "TenantAdEvent"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
CREATE POLICY "tenant_ad_event_platform_admin" ON "TenantAdEvent"
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN')
  WITH CHECK (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

CREATE INDEX "TenantAdEvent_tenant_created_idx"
  ON "TenantAdEvent" ("tenantId", "createdAt" DESC);
CREATE INDEX "TenantAdEvent_tenant_slot_created_idx"
  ON "TenantAdEvent" ("tenantId", "slotId", "createdAt" DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'whitelabel_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      "TenantAdPolicy", "TenantAdEvent" TO whitelabel_app;
    GRANT SELECT, UPDATE ON TABLE "Plan" TO whitelabel_app;
  END IF;
END $$;
