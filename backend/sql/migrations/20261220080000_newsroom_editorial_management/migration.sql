ALTER TYPE "ArticleStatus" ADD VALUE IF NOT EXISTS 'IN_REVIEW';
ALTER TYPE "ArticleStatus" ADD VALUE IF NOT EXISTS 'APPROVED';
ALTER TYPE "ArticleStatus" ADD VALUE IF NOT EXISTS 'SCHEDULED';

ALTER TABLE "Article"
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "approvedBy" TEXT,
  ADD COLUMN "scheduledAt" TIMESTAMP(3),
  ADD COLUMN "isBreaking" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN language TEXT NOT NULL DEFAULT 'te',
  ADD COLUMN "translationGroupId" TEXT,
  ADD COLUMN "socialTitle" TEXT,
  ADD COLUMN "socialDescription" TEXT,
  ADD COLUMN "noIndex" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD CONSTRAINT "Article_language_check" CHECK (language IN ('te', 'en')),
  ADD CONSTRAINT "Article_approvedBy_fkey"
    FOREIGN KEY ("approvedBy") REFERENCES "User" ("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Article_tenant_scheduled_idx"
  ON "Article" ("tenantId", status, "scheduledAt");
CREATE INDEX "Article_tenant_breaking_idx"
  ON "Article" ("tenantId", "publishedAt" DESC)
  WHERE "isBreaking" = TRUE AND status = 'PUBLISHED';
CREATE UNIQUE INDEX "Article_translation_group_language_key"
  ON "Article" ("tenantId", "translationGroupId", language)
  WHERE "translationGroupId" IS NOT NULL;

ALTER TABLE "ArticleCategory"
  ADD COLUMN "regionLevel" TEXT NOT NULL DEFAULT 'GENERAL',
  ADD CONSTRAINT "ArticleCategory_regionLevel_check"
    CHECK ("regionLevel" IN ('GENERAL', 'DISTRICT', 'MANDAL', 'VILLAGE'));

CREATE TABLE "ArticleAuthor" (
  "tenantId" TEXT NOT NULL,
  "articleId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ArticleAuthor_pkey" PRIMARY KEY ("tenantId", "articleId", "userId"),
  CONSTRAINT "ArticleAuthor_article_fkey"
    FOREIGN KEY ("articleId", "tenantId") REFERENCES "Article" ("id", "tenantId")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ArticleAuthor_membership_fkey"
    FOREIGN KEY ("tenantId", "userId") REFERENCES "TenantMembership" ("tenantId", "userId")
    ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "ArticleAuthor" ("tenantId", "articleId", "userId", position)
SELECT article."tenantId", article.id, article."authorId", 0
FROM "Article" article
JOIN "TenantMembership" membership
  ON membership."tenantId" = article."tenantId"
  AND membership."userId" = article."authorId"
WHERE article."authorId" IS NOT NULL AND membership.status = 'ACTIVE'
ON CONFLICT ("tenantId", "articleId", "userId") DO NOTHING;

CREATE TABLE "ArticleEditorialAssignment" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "articleId" TEXT NOT NULL,
  "assignedToUserId" TEXT NOT NULL,
  "assignedByUserId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "dueAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ArticleEditorialAssignment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ArticleEditorialAssignment_role_check"
    CHECK ("role" IN ('EDITOR', 'REVIEWER')),
  CONSTRAINT "ArticleEditorialAssignment_article_fkey"
    FOREIGN KEY ("articleId", "tenantId") REFERENCES "Article" ("id", "tenantId")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ArticleEditorialAssignment_assignee_fkey"
    FOREIGN KEY ("tenantId", "assignedToUserId")
    REFERENCES "TenantMembership" ("tenantId", "userId")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ArticleEditorialAssignment_assigner_fkey"
    FOREIGN KEY ("tenantId", "assignedByUserId")
    REFERENCES "TenantMembership" ("tenantId", "userId")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ArticleEditorialAssignment_unique"
    UNIQUE ("tenantId", "articleId", "assignedToUserId", "role")
);

CREATE TABLE "ArticleRelatedArticle" (
  "tenantId" TEXT NOT NULL,
  "articleId" TEXT NOT NULL,
  "relatedArticleId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ArticleRelatedArticle_pkey"
    PRIMARY KEY ("tenantId", "articleId", "relatedArticleId"),
  CONSTRAINT "ArticleRelatedArticle_not_self_check"
    CHECK ("articleId" <> "relatedArticleId"),
  CONSTRAINT "ArticleRelatedArticle_article_fkey"
    FOREIGN KEY ("articleId", "tenantId") REFERENCES "Article" ("id", "tenantId")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ArticleRelatedArticle_related_fkey"
    FOREIGN KEY ("relatedArticleId", "tenantId") REFERENCES "Article" ("id", "tenantId")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ArticleRevision" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "articleId" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ArticleRevision_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ArticleRevision_article_fkey"
    FOREIGN KEY ("articleId", "tenantId") REFERENCES "Article" ("id", "tenantId")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ArticleRevision_createdBy_fkey"
    FOREIGN KEY ("createdBy") REFERENCES "User" ("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "TenantMediaAsset" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "publicUrl" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "sizeBytes" BIGINT NOT NULL,
  "altText" TEXT NOT NULL DEFAULT '',
  "caption" TEXT NOT NULL DEFAULT '',
  "uploadedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TenantMediaAsset_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TenantMediaAsset_tenant_key_key" UNIQUE ("tenantId", "key"),
  CONSTRAINT "TenantMediaAsset_size_check" CHECK ("sizeBytes" > 0),
  CONSTRAINT "TenantMediaAsset_tenant_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TenantMediaAsset_uploadedBy_fkey"
    FOREIGN KEY ("uploadedBy") REFERENCES "User" ("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ArticleAuthor_tenant_article_position_idx"
  ON "ArticleAuthor" ("tenantId", "articleId", "position");
CREATE INDEX "ArticleEditorialAssignment_tenant_assignee_idx"
  ON "ArticleEditorialAssignment" ("tenantId", "assignedToUserId", "createdAt" DESC);
CREATE INDEX "ArticleRelatedArticle_tenant_related_idx"
  ON "ArticleRelatedArticle" ("tenantId", "relatedArticleId");
CREATE INDEX "ArticleRevision_tenant_article_created_idx"
  ON "ArticleRevision" ("tenantId", "articleId", "createdAt" DESC);
CREATE INDEX "TenantMediaAsset_tenant_created_idx"
  ON "TenantMediaAsset" ("tenantId", "createdAt" DESC);

ALTER TABLE "ArticleAuthor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ArticleAuthor" FORCE ROW LEVEL SECURITY;
CREATE POLICY "article_author_tenant_isolation" ON "ArticleAuthor"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));

ALTER TABLE "ArticleEditorialAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ArticleEditorialAssignment" FORCE ROW LEVEL SECURITY;
CREATE POLICY "article_assignment_tenant_isolation" ON "ArticleEditorialAssignment"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));

ALTER TABLE "ArticleRelatedArticle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ArticleRelatedArticle" FORCE ROW LEVEL SECURITY;
CREATE POLICY "article_related_tenant_isolation" ON "ArticleRelatedArticle"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));

ALTER TABLE "ArticleRevision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ArticleRevision" FORCE ROW LEVEL SECURITY;
CREATE POLICY "article_revision_tenant_isolation" ON "ArticleRevision"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));

ALTER TABLE "TenantMediaAsset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantMediaAsset" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_media_asset_isolation" ON "TenantMediaAsset"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'whitelabel_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      "ArticleAuthor", "ArticleEditorialAssignment", "ArticleRelatedArticle",
      "ArticleRevision", "TenantMediaAsset" TO whitelabel_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      "Article", "ArticleCategory" TO whitelabel_app;
  END IF;
END $$;
