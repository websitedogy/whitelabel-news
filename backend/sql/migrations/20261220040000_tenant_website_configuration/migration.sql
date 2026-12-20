CREATE TABLE "TenantWebsiteConfig" (
  "tenantId" TEXT NOT NULL,
  "seo" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "menus" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "pages" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "ads" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "addons" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "updatedBy" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TenantWebsiteConfig_pkey" PRIMARY KEY ("tenantId"),
  CONSTRAINT "TenantWebsiteConfig_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TenantWebsiteConfig_updatedBy_fkey"
    FOREIGN KEY ("updatedBy") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

ALTER TABLE "TenantWebsiteConfig" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantWebsiteConfig" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_website_config_isolation"
  ON "TenantWebsiteConfig"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
