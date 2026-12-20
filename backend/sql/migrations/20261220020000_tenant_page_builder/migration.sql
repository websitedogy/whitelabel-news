ALTER TABLE "TenantHomepageConfig"
  ADD COLUMN "canvasLayout" JSONB NOT NULL DEFAULT '{"rows":[],"customCss":""}'::jsonb,
  ADD COLUMN "publishedCanvasLayout" JSONB NOT NULL DEFAULT '{"rows":[],"customCss":""}'::jsonb,
  ADD CONSTRAINT "TenantHomepageConfig_canvasLayout_check"
    CHECK (jsonb_typeof("canvasLayout") = 'object'),
  ADD CONSTRAINT "TenantHomepageConfig_publishedCanvasLayout_check"
    CHECK (jsonb_typeof("publishedCanvasLayout") = 'object');
