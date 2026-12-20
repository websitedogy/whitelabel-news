CREATE TABLE "TenantHomepageConfig" (
  "tenantId" TEXT NOT NULL,
  "themeId" TEXT NOT NULL DEFAULT 'modern',
  "widgets" JSONB NOT NULL DEFAULT
    '[{"type":"featured-story","enabled":true},{"type":"latest-stories","enabled":true},{"type":"category-feed","enabled":false},{"type":"newsroom-note","enabled":false}]'::jsonb,
  "updatedBy" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TenantHomepageConfig_pkey" PRIMARY KEY ("tenantId"),
  CONSTRAINT "TenantHomepageConfig_themeId_check"
    CHECK ("themeId" IN ('modern', 'classic', 'magazine')),
  CONSTRAINT "TenantHomepageConfig_widgets_check"
    CHECK (jsonb_typeof("widgets") = 'array' AND jsonb_array_length("widgets") = 4),
  CONSTRAINT "TenantHomepageConfig_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TenantHomepageConfig_updatedBy_fkey"
    FOREIGN KEY ("updatedBy") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

ALTER TABLE "TenantHomepageConfig" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantHomepageConfig" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_homepage_config_isolation" ON "TenantHomepageConfig"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
