ALTER TABLE "Article"
  ADD COLUMN "subtitle" TEXT,
  ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "postType" TEXT NOT NULL DEFAULT 'NEWS',
  ADD COLUMN "seoTitle" TEXT,
  ADD COLUMN "metaDescription" TEXT,
  ADD COLUMN "focusKeyword" TEXT,
  ADD COLUMN "isPillarContent" BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX "Article_id_tenantId_key" ON "Article" ("id", "tenantId");

CREATE TABLE "ArticleCategory" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ArticleCategory_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ArticleCategory_id_tenantId_key" UNIQUE ("id", "tenantId"),
  CONSTRAINT "ArticleCategory_tenantId_slug_key" UNIQUE ("tenantId", "slug"),
  CONSTRAINT "ArticleCategory_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ArticleCategory_tenantId_idx" ON "ArticleCategory" ("tenantId");

CREATE TABLE "ArticleCategoryAssignment" (
  "tenantId" TEXT NOT NULL,
  "articleId" TEXT NOT NULL,
  "categoryId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ArticleCategoryAssignment_pkey"
    PRIMARY KEY ("tenantId", "articleId", "categoryId"),
  CONSTRAINT "ArticleCategoryAssignment_article_fkey"
    FOREIGN KEY ("articleId", "tenantId")
    REFERENCES "Article" ("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ArticleCategoryAssignment_category_fkey"
    FOREIGN KEY ("categoryId", "tenantId")
    REFERENCES "ArticleCategory" ("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ArticleCategoryAssignment_category_idx"
  ON "ArticleCategoryAssignment" ("tenantId", "categoryId");

ALTER TABLE "ArticleCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ArticleCategory" FORCE ROW LEVEL SECURITY;
CREATE POLICY "article_category_tenant_isolation" ON "ArticleCategory"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));

ALTER TABLE "ArticleCategoryAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ArticleCategoryAssignment" FORCE ROW LEVEL SECURITY;
CREATE POLICY "article_category_assignment_tenant_isolation"
  ON "ArticleCategoryAssignment"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
