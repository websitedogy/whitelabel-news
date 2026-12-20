CREATE TABLE "TenantWebsitePageRevision" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
  "tenantId" TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "title" TEXT,
  "draftCanvas" JSONB NOT NULL DEFAULT '{"rows":[],"customCss":""}'::jsonb,
  "publishedCanvas" JSONB NOT NULL DEFAULT '{"rows":[],"customCss":""}'::jsonb,
  "publishedBy" TEXT,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TenantWebsitePageRevision_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TenantWebsitePageRevision_targetType_check"
    CHECK ("targetType" IN ('homepage','article','category','static','contact','about')),
  CONSTRAINT "TenantWebsitePageRevision_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TenantWebsitePageRevision_publishedBy_fkey"
    FOREIGN KEY ("publishedBy") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

ALTER TABLE "TenantWebsitePageRevision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantWebsitePageRevision" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_website_page_revision_isolation"
  ON "TenantWebsitePageRevision"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));

CREATE INDEX "TenantWebsitePageRevision_lookup_idx"
  ON "TenantWebsitePageRevision" ("tenantId", "targetType", "targetId", "publishedAt" DESC);
