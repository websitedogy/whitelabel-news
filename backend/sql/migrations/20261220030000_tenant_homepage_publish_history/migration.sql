CREATE TABLE "TenantHomepagePublishRevision" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
  "tenantId" TEXT NOT NULL,
  "themeId" TEXT NOT NULL,
  "locale" TEXT NOT NULL,
  "widgets" JSONB NOT NULL,
  "breakingStories" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "canvasLayout" JSONB NOT NULL DEFAULT '{"rows":[],"customCss":""}'::jsonb,
  "publishedCanvasLayout" JSONB NOT NULL DEFAULT '{"rows":[],"customCss":""}'::jsonb,
  "publishedBy" TEXT,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TenantHomepagePublishRevision_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TenantHomepagePublishRevision_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TenantHomepagePublishRevision_publishedBy_fkey"
    FOREIGN KEY ("publishedBy") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

ALTER TABLE "TenantHomepagePublishRevision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantHomepagePublishRevision" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_homepage_publish_revision_isolation"
  ON "TenantHomepagePublishRevision"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
