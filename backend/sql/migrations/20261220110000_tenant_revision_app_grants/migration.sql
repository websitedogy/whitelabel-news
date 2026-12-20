DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'whitelabel_app') THEN
    GRANT SELECT, INSERT ON TABLE
      "TenantHomepagePublishRevision",
      "TenantWebsitePageRevision"
      TO whitelabel_app;
  END IF;
END $$;
