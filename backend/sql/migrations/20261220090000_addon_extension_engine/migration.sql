ALTER TABLE "Plan"
  ADD COLUMN "allowedAddonIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "PlatformAddon" (
  "id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlatformAddon_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PlatformAddon_status_check"
    CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED'))
);

INSERT INTO "PlatformAddon" ("id") VALUES
  ('google-analytics'),
  ('google-adsense'),
  ('whatsapp-sharing'),
  ('newsletter'),
  ('push-notifications'),
  ('social-media'),
  ('seo-pro'),
  ('reader-membership'),
  ('video-integration')
ON CONFLICT ("id") DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'whitelabel_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlatformAddon" TO whitelabel_app;
    GRANT SELECT, UPDATE ON TABLE "Plan" TO whitelabel_app;
  END IF;
END $$;
