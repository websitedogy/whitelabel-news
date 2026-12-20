ALTER TABLE "TenantHomepageConfig"
  ALTER COLUMN widgets SET DEFAULT
    '[{"type":"headline-ticker","enabled":true},{"type":"featured-story","enabled":true},{"type":"latest-stories","enabled":true},{"type":"category-feed","enabled":false},{"type":"newsroom-note","enabled":false}]'::jsonb;

ALTER TABLE "TenantHomepageConfig"
  DROP CONSTRAINT "TenantHomepageConfig_widgets_check";

UPDATE "TenantHomepageConfig"
  SET widgets = '[{"type":"headline-ticker","enabled":true}]'::jsonb || widgets;

ALTER TABLE "TenantHomepageConfig"
  ADD CONSTRAINT "TenantHomepageConfig_widgets_check"
    CHECK (jsonb_typeof("widgets") = 'array' AND jsonb_array_length("widgets") = 5);
