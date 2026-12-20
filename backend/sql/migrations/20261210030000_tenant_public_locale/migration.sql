ALTER TABLE "TenantHomepageConfig"
  ADD COLUMN "locale" TEXT NOT NULL DEFAULT 'te-IN',
  ADD CONSTRAINT "TenantHomepageConfig_locale_check"
    CHECK ("locale" IN ('te-IN', 'en-US'));
