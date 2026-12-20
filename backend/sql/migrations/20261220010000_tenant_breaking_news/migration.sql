ALTER TABLE "TenantHomepageConfig"
  ADD COLUMN "breakingStories" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD CONSTRAINT "TenantHomepageConfig_breakingStories_check"
    CHECK (
      jsonb_typeof("breakingStories") = 'array'
      AND jsonb_array_length("breakingStories") <= 10
    );
