ALTER TABLE "ArticleCategory"
  ADD COLUMN "parentId" TEXT,
  ADD CONSTRAINT "ArticleCategory_parent_not_self_check"
    CHECK ("parentId" IS NULL OR "parentId" <> "id"),
  ADD CONSTRAINT "ArticleCategory_parent_tenant_fkey"
    FOREIGN KEY ("parentId", "tenantId")
    REFERENCES "ArticleCategory" ("id", "tenantId")
    ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "ArticleCategory_tenantId_parentId_idx"
  ON "ArticleCategory" ("tenantId", "parentId");
