import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { AuthContext } from '../auth/tenant.middleware.js';
import { DatabaseService } from '../database/database.service.js';
import type {
  CreateArticleCategoryDto,
  CreateDraftArticleDto,
  UpdateArticleCategoryDto,
  UpdateDraftArticleDto,
} from './editor.dto.js';

@Injectable()
export class EditorService {
  constructor(private readonly database: DatabaseService) {}

  async getEditorContext(tenantId: string, auth: AuthContext) {
    const tenant = await this.database.withTenantTransaction(
      tenantId,
      async (tx) => {
        const result = await tx.query({
          text: `SELECT id, name, slug, "organizationName", "primaryDomain",
            "customDomain", status FROM "Tenant" WHERE id = $1`,
          values: [tenantId],
        });
        return result.rows[0];
      },
    );
    if (!tenant) {
      throw new NotFoundException('Tenant context unavailable.');
    }

    const perms = new Set(auth.permissions ?? []);

    return {
      tenant,
      membershipId: auth.membershipId ?? null,
      permissions: Array.from(perms).sort(),
      modules: {
        articles:
          perms.has('articles.view') ||
          perms.has('articles.create') ||
          perms.has('articles.review') ||
          perms.has('articles.publish'),
        categories: perms.has('categories.view'),
        media: perms.has('media.view') || perms.has('media.upload'),
        seo: perms.has('seo.view'),
        reports: perms.has('reports.view'),
        profile: perms.has('profile.view') || perms.has('profile.edit'),
        editorsDirectory: perms.has('editors.view'),
      },
    };
  }

  async listArticles(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query({
        text: `SELECT a.*, row_to_json(author_row) AS author,
            COALESCE(category_rows.categories, '[]'::json) AS categories
          FROM "Article" a
          LEFT JOIN (
            SELECT id, name, email FROM "User"
          ) author_row ON author_row.id = a."authorId"
          LEFT JOIN LATERAL (
            SELECT json_agg(json_build_object(
                'id', c.id, 'name', c.name, 'slug', c.slug,
                'parentId', c."parentId", 'parentName', parent.name,
                'parentSlug', parent.slug
              ) ORDER BY COALESCE(parent.name, c.name), c."parentId" NULLS FIRST,
                c.name) AS categories
            FROM "ArticleCategoryAssignment" assignment
            JOIN "ArticleCategory" c
              ON c.id = assignment."categoryId"
              AND c."tenantId" = assignment."tenantId"
            LEFT JOIN "ArticleCategory" parent
              ON parent.id = c."parentId" AND parent."tenantId" = c."tenantId"
            WHERE assignment."articleId" = a.id
              AND assignment."tenantId" = a."tenantId"
          ) category_rows ON TRUE
          WHERE a."tenantId" = $1
          ORDER BY a."updatedAt" DESC`,
        values: [tenantId],
      });
      return result.rows;
    });
  }

  async getArticle(tenantId: string, articleId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query({
        text: `SELECT a.*, CASE WHEN u.id IS NULL THEN NULL
            ELSE json_build_object('id', u.id, 'name', u.name, 'email', u.email)
          END AS author,
          COALESCE(category_rows.categories, '[]'::json) AS categories,
          COALESCE(category_rows.category_ids, '[]'::json) AS "categoryIds"
          FROM "Article" a
          LEFT JOIN "User" u ON u.id = a."authorId"
          LEFT JOIN LATERAL (
            SELECT
              json_agg(json_build_object(
                'id', c.id, 'name', c.name, 'slug', c.slug,
                'parentId', c."parentId", 'parentName', parent.name
              ) ORDER BY COALESCE(parent.name, c.name), c."parentId" NULLS FIRST,
                c.name) AS categories,
              json_agg(c.id ORDER BY c.name) AS category_ids
            FROM "ArticleCategoryAssignment" assignment
            JOIN "ArticleCategory" c
              ON c.id = assignment."categoryId"
              AND c."tenantId" = assignment."tenantId"
            LEFT JOIN "ArticleCategory" parent
              ON parent.id = c."parentId" AND parent."tenantId" = c."tenantId"
            WHERE assignment."articleId" = a.id
              AND assignment."tenantId" = a."tenantId"
          ) category_rows ON TRUE
          WHERE a.id = $1 AND a."tenantId" = $2`,
        values: [articleId, tenantId],
      });
      const article = result.rows[0];
      if (!article) {
        throw new NotFoundException('Article not found in this tenant.');
      }
      return article;
    });
  }

  async createArticle(
    tenantId: string,
    actorUserId: string,
    dto: CreateDraftArticleDto,
    allowImmediatePublish = false,
  ) {
    const title = dto.title.trim();
    const baseSlug = this.slugify(dto.slug?.trim() || title) || 'article';
    const summary = dto.summary?.trim() || null;
    const subtitle = dto.subtitle?.trim() || null;
    const content = dto.content?.trim() || null;
    const imageUrl = dto.imageUrl?.trim() || null;
    const shouldPublish = Boolean(dto.publish && allowImmediatePublish);

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const slug = await this.uniqueSlug(tx, tenantId, baseSlug);
      const result = await tx.query({
        text: `INSERT INTO "Article" (
            id, "tenantId", "authorId", slug, title, summary, subtitle,
            content, "imageUrl", tags, "postType", "seoTitle",
            "metaDescription", "focusKeyword", "isPillarContent",
            status, "publishedAt", "createdAt", "updatedAt"
          )
          VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
            $13, $14, $15, $16::"ArticleStatus", $17, NOW(), NOW()
          )
          RETURNING *`,
        values: [
          randomUUID(),
          tenantId,
          actorUserId,
          slug,
          title,
          summary,
          subtitle,
          content,
          imageUrl,
          this.normalizeTags(dto.tags),
          dto.postType ?? 'NEWS',
          dto.seoTitle?.trim() || null,
          dto.metaDescription?.trim() || null,
          dto.focusKeyword?.trim() || null,
          Boolean(dto.isPillarContent),
          shouldPublish ? 'PUBLISHED' : 'DRAFT',
          shouldPublish ? new Date() : null,
        ],
      });
      const created = result.rows[0];
      await this.setArticleCategories(
        tx,
        tenantId,
        created.id,
        dto.categoryIds ?? [],
      );

      await this.recordAudit(
        tx,
        tenantId,
        actorUserId,
        shouldPublish ? 'ARTICLE_PUBLISH' : 'ARTICLE_CREATED',
        created.id,
        {
          title: created.title,
          slug: created.slug,
          status: created.status,
        },
      );

      return created;
    });
  }

  async updateArticle(
    tenantId: string,
    auth: AuthContext,
    isAdmin: boolean,
    articleId: string,
    dto: UpdateDraftArticleDto,
  ) {
    const perms = new Set(auth.permissions ?? []);
    if (
      !isAdmin &&
      !perms.has('articles.edit_all') &&
      !perms.has('articles.edit_own')
    ) {
      throw new ForbiddenException('Missing permission to edit articles.');
    }

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const existingResult = await tx.query({
        text: `SELECT * FROM "Article" WHERE id = $1 AND "tenantId" = $2`,
        values: [articleId, tenantId],
      });
      const existing = existingResult.rows[0];
      if (!existing) {
        throw new NotFoundException('Article not found in this tenant.');
      }

      if (
        !isAdmin &&
        !perms.has('articles.edit_all') &&
        existing.authorId !== auth.userId
      ) {
        throw new ForbiddenException(
          'Editors with articles.edit_own can only edit their own articles.',
        );
      }

      const nextTitle = dto.title?.trim() || existing.title;
      const nextSlug =
        dto.slug !== undefined
          ? await this.uniqueSlug(
              tx,
              tenantId,
              this.slugify(dto.slug.trim()) || 'article',
              existing.id,
            )
          : existing.slug;
      const nextSummary =
        dto.summary !== undefined
          ? dto.summary.trim() || null
          : existing.summary;
      const nextSubtitle =
        dto.subtitle !== undefined
          ? dto.subtitle.trim() || null
          : existing.subtitle;
      const nextContent =
        dto.content !== undefined
          ? dto.content.trim() || null
          : existing.content;
      const nextImageUrl =
        dto.imageUrl !== undefined
          ? dto.imageUrl.trim() || null
          : existing.imageUrl;
      const nextTags =
        dto.tags !== undefined
          ? this.normalizeTags(dto.tags)
          : (existing.tags ?? []);
      const nextPostType = dto.postType ?? existing.postType ?? 'NEWS';
      const nextSeoTitle =
        dto.seoTitle !== undefined
          ? dto.seoTitle.trim() || null
          : existing.seoTitle;
      const nextMetaDescription =
        dto.metaDescription !== undefined
          ? dto.metaDescription.trim() || null
          : existing.metaDescription;
      const nextFocusKeyword =
        dto.focusKeyword !== undefined
          ? dto.focusKeyword.trim() || null
          : existing.focusKeyword;
      const nextIsPillarContent =
        dto.isPillarContent ?? existing.isPillarContent ?? false;

      const updatedResult = await tx.query({
        text: `UPDATE "Article"
          SET title = $3, summary = $4, subtitle = $5, content = $6,
              "imageUrl" = $7, tags = $8, "postType" = $9, "seoTitle" = $10,
              "metaDescription" = $11, "focusKeyword" = $12,
              "isPillarContent" = $13, slug = $14, "updatedAt" = NOW()
          WHERE id = $1 AND "tenantId" = $2 RETURNING *`,
        values: [
          existing.id,
          tenantId,
          nextTitle,
          nextSummary,
          nextSubtitle,
          nextContent,
          nextImageUrl,
          nextTags,
          nextPostType,
          nextSeoTitle,
          nextMetaDescription,
          nextFocusKeyword,
          nextIsPillarContent,
          nextSlug,
        ],
      });
      const updated = updatedResult.rows[0];
      if (dto.categoryIds !== undefined) {
        await this.setArticleCategories(
          tx,
          tenantId,
          existing.id,
          dto.categoryIds,
        );
      }

      await this.recordAudit(
        tx,
        tenantId,
        auth.userId,
        'ARTICLE_UPDATED',
        existing.id,
      );

      return updated;
    });
  }

  async listCategories(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query({
        text: `SELECT c.id, c.name, c.slug, c."parentId",
            parent.name AS "parentName", c."createdAt",
            (SELECT COUNT(DISTINCT assignment."articleId")::int
              FROM "ArticleCategoryAssignment" assignment
              JOIN "ArticleCategory" assigned
                ON assigned.id = assignment."categoryId"
                AND assigned."tenantId" = assignment."tenantId"
              WHERE assignment."tenantId" = c."tenantId"
                AND (assigned.id = c.id OR assigned."parentId" = c.id)
            ) AS "articleCount",
            (SELECT COUNT(*)::int FROM "ArticleCategory" child
              WHERE child."tenantId" = c."tenantId"
                AND child."parentId" = c.id) AS "childCount"
          FROM "ArticleCategory" c
          LEFT JOIN "ArticleCategory" parent
            ON parent.id = c."parentId" AND parent."tenantId" = c."tenantId"
          WHERE c."tenantId" = $1
          ORDER BY COALESCE(parent.name, c.name), c."parentId" NULLS FIRST,
            c.name`,
        values: [tenantId],
      });
      return result.rows;
    });
  }

  async createCategory(tenantId: string, dto: CreateArticleCategoryDto) {
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('Category name is required.');
    }

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const parent = await this.validateCategoryParent(
        tx,
        tenantId,
        dto.parentId ?? null,
      );
      const existing = await tx.query<{ id: string }>({
        text: `SELECT id FROM "ArticleCategory"
          WHERE "tenantId" = $1 AND lower(name) = lower($2) LIMIT 1`,
        values: [tenantId, name],
      });
      if (existing.rows[0]) {
        throw new ConflictException('This tenant category already exists.');
      }

      const slug = await this.uniqueCategorySlug(
        tx,
        tenantId,
        this.slugify(name) || `category-${randomUUID().slice(0, 8)}`,
      );
      const result = await tx.query({
        text: `INSERT INTO "ArticleCategory"
            (id, "tenantId", name, slug, "parentId", "createdAt", "updatedAt")
          VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
          RETURNING id, name, slug, "parentId", "createdAt"`,
        values: [randomUUID(), tenantId, name, slug, parent?.id ?? null],
      });
      return { ...result.rows[0], parentName: parent?.name ?? null };
    });
  }

  async updateCategory(
    tenantId: string,
    categoryId: string,
    dto: UpdateArticleCategoryDto,
  ) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const existingResult = await tx.query<{
        id: string;
        name: string;
        slug: string;
        parentId: string | null;
      }>({
        text: `SELECT id, name, slug, "parentId" FROM "ArticleCategory"
          WHERE id = $1 AND "tenantId" = $2`,
        values: [categoryId, tenantId],
      });
      const existing = existingResult.rows[0];
      if (!existing) {
        throw new NotFoundException('Category not found in this tenant.');
      }

      const name = dto.name === undefined ? existing.name : dto.name.trim();
      if (!name) {
        throw new BadRequestException('Category name is required.');
      }
      const parentId =
        dto.parentId === undefined ? existing.parentId : dto.parentId;
      const parent = await this.validateCategoryParent(
        tx,
        tenantId,
        parentId,
        categoryId,
      );
      const duplicate = await tx.query<{ id: string }>({
        text: `SELECT id FROM "ArticleCategory"
          WHERE "tenantId" = $1 AND lower(name) = lower($2) AND id <> $3
          LIMIT 1`,
        values: [tenantId, name, categoryId],
      });
      if (duplicate.rows[0]) {
        throw new ConflictException('This tenant category already exists.');
      }

      const slug =
        name === existing.name
          ? existing.slug
          : await this.uniqueCategorySlug(
              tx,
              tenantId,
              this.slugify(name) || `category-${randomUUID().slice(0, 8)}`,
              categoryId,
            );
      const result = await tx.query({
        text: `UPDATE "ArticleCategory"
          SET name = $3, slug = $4, "parentId" = $5, "updatedAt" = NOW()
          WHERE id = $1 AND "tenantId" = $2
          RETURNING id, name, slug, "parentId", "createdAt"`,
        values: [categoryId, tenantId, name, slug, parent?.id ?? null],
      });
      return { ...result.rows[0], parentName: parent?.name ?? null };
    });
  }

  async deleteCategory(tenantId: string, categoryId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query({
        text: `DELETE FROM "ArticleCategory"
          WHERE id = $1 AND "tenantId" = $2 RETURNING id`,
        values: [categoryId, tenantId],
      });
      if (!result.rows[0]) {
        throw new NotFoundException('Category not found in this tenant.');
      }
      return { deleted: true, id: categoryId };
    });
  }

  private async validateCategoryParent(
    tx: import('pg').PoolClient,
    tenantId: string,
    parentId: string | null,
    categoryId?: string,
  ): Promise<{ id: string; name: string } | null> {
    if (!parentId) {
      return null;
    }
    if (parentId === categoryId) {
      throw new BadRequestException('A category cannot be its own parent.');
    }

    const parentResult = await tx.query<{
      id: string;
      name: string;
      parentId: string | null;
    }>({
      text: `SELECT id, name, "parentId" FROM "ArticleCategory"
        WHERE id = $1 AND "tenantId" = $2`,
      values: [parentId, tenantId],
    });
    const parent = parentResult.rows[0];
    if (!parent) {
      throw new NotFoundException('Parent category not found in this tenant.');
    }
    if (parent.parentId) {
      throw new BadRequestException(
        'Subcategories can only be nested one level deep.',
      );
    }

    if (categoryId) {
      const childResult = await tx.query<{ id: string }>({
        text: `SELECT id FROM "ArticleCategory"
          WHERE "tenantId" = $1 AND "parentId" = $2 LIMIT 1`,
        values: [tenantId, categoryId],
      });
      if (childResult.rows[0]) {
        throw new BadRequestException(
          'A category with subcategories cannot become a subcategory.',
        );
      }
    }
    return { id: parent.id, name: parent.name };
  }

  private async uniqueCategorySlug(
    tx: import('pg').PoolClient,
    tenantId: string,
    baseSlug: string,
    excludeCategoryId?: string,
  ): Promise<string> {
    const result = await tx.query<{ slug: string }>({
      text: `SELECT slug FROM "ArticleCategory" WHERE "tenantId" = $1
        AND (slug = $2 OR slug LIKE $3)
        AND ($4::text IS NULL OR id <> $4)`,
      values: [tenantId, baseSlug, `${baseSlug}-%`, excludeCategoryId ?? null],
    });
    const existing = new Set(result.rows.map((row) => row.slug));
    if (!existing.has(baseSlug)) {
      return baseSlug;
    }
    let suffix = 2;
    while (existing.has(`${baseSlug}-${suffix}`)) {
      suffix += 1;
    }
    return `${baseSlug}-${suffix}`;
  }

  private slugify(value: string): string {
    return value
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  private normalizeTags(tags: string[] | undefined): string[] {
    return [...new Set((tags ?? []).map((tag) => tag.trim()).filter(Boolean))];
  }

  private async uniqueSlug(
    tx: import('pg').PoolClient,
    tenantId: string,
    baseSlug: string,
    excludeArticleId?: string,
  ): Promise<string> {
    const result = await tx.query<{ slug: string }>({
      text: `SELECT slug FROM "Article" WHERE "tenantId" = $1
        AND (slug = $2 OR slug LIKE $3)
        AND ($4::text IS NULL OR id <> $4)`,
      values: [tenantId, baseSlug, `${baseSlug}-%`, excludeArticleId ?? null],
    });
    const existing = new Set(result.rows.map((row) => row.slug));
    if (!existing.has(baseSlug)) {
      return baseSlug;
    }
    let suffix = 2;
    while (existing.has(`${baseSlug}-${suffix}`)) {
      suffix += 1;
    }
    return `${baseSlug}-${suffix}`;
  }

  private async setArticleCategories(
    tx: import('pg').PoolClient,
    tenantId: string,
    articleId: string,
    categoryIds: string[],
  ): Promise<void> {
    const uniqueIds = [...new Set(categoryIds)];
    if (uniqueIds.length) {
      const categories = await tx.query<{ id: string }>({
        text: `SELECT id FROM "ArticleCategory"
          WHERE "tenantId" = $1 AND id = ANY($2::text[])`,
        values: [tenantId, uniqueIds],
      });
      if (categories.rowCount !== uniqueIds.length) {
        throw new NotFoundException(
          'One or more selected categories are not available in this tenant.',
        );
      }
    }

    await tx.query({
      text: `DELETE FROM "ArticleCategoryAssignment"
        WHERE "tenantId" = $1 AND "articleId" = $2`,
      values: [tenantId, articleId],
    });
    if (uniqueIds.length) {
      await tx.query({
        text: `INSERT INTO "ArticleCategoryAssignment"
            ("tenantId", "articleId", "categoryId")
          SELECT $1, $2, category_id
          FROM unnest($3::text[]) AS category_id`,
        values: [tenantId, articleId, uniqueIds],
      });
    }
  }

  async transitionArticleAction(
    tenantId: string,
    actorUserId: string,
    articleId: string,
    action: 'REVIEW' | 'APPROVE' | 'REJECT' | 'PUBLISH',
  ) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const existingResult = await tx.query({
        text: `SELECT * FROM "Article" WHERE id = $1 AND "tenantId" = $2`,
        values: [articleId, tenantId],
      });
      const existing = existingResult.rows[0];
      if (!existing) {
        throw new NotFoundException('Article not found in this tenant.');
      }

      const nextStatus =
        action === 'PUBLISH'
          ? 'PUBLISHED'
          : action === 'REJECT'
            ? 'DRAFT'
            : existing.status;

      const updatedResult = await tx.query({
        text: `UPDATE "Article"
          SET status = $3::"ArticleStatus",
              "publishedAt" = COALESCE("publishedAt", $4),
              "updatedAt" = NOW()
          WHERE id = $1 AND "tenantId" = $2 RETURNING *`,
        values: [
          existing.id,
          tenantId,
          nextStatus,
          nextStatus === 'PUBLISHED' ? new Date() : null,
        ],
      });
      const updated = updatedResult.rows[0];

      await this.recordAudit(
        tx,
        tenantId,
        actorUserId,
        `ARTICLE_${action}`,
        existing.id,
        {
          status: nextStatus,
        },
      );

      return updated;
    });
  }

  async deleteArticle(
    tenantId: string,
    auth: AuthContext,
    isAdmin: boolean,
    articleId: string,
  ) {
    const perms = new Set(auth.permissions ?? []);
    if (
      !isAdmin &&
      !perms.has('articles.delete_all') &&
      !perms.has('articles.delete_own')
    ) {
      throw new ForbiddenException('Missing permission to delete articles.');
    }

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const existingResult = await tx.query({
        text: `SELECT * FROM "Article" WHERE id = $1 AND "tenantId" = $2`,
        values: [articleId, tenantId],
      });
      const existing = existingResult.rows[0];
      if (!existing) {
        throw new NotFoundException('Article not found in this tenant.');
      }

      if (
        !isAdmin &&
        !perms.has('articles.delete_all') &&
        existing.authorId !== auth.userId
      ) {
        throw new ForbiddenException(
          'Editors with articles.delete_own can only delete their own articles.',
        );
      }

      await tx.query({
        text: `DELETE FROM "Article" WHERE id = $1 AND "tenantId" = $2`,
        values: [existing.id, tenantId],
      });
      await this.recordAudit(
        tx,
        tenantId,
        auth.userId,
        'ARTICLE_DELETED',
        existing.id,
      );

      return { deleted: true, id: existing.id };
    });
  }

  private async recordAudit(
    tx: import('pg').PoolClient,
    tenantId: string,
    actorUserId: string,
    action: string,
    targetId: string,
    metadata?: Record<string, unknown>,
  ) {
    await tx.query({
      text: `INSERT INTO "AuditLog"
        (id, "tenantId", "actorUserId", action, "targetType", "targetId", metadata)
        VALUES ($1, $2, $3, $4, 'Article', $5, $6::jsonb)`,
      values: [
        randomUUID(),
        tenantId,
        actorUserId,
        action,
        targetId,
        metadata ? JSON.stringify(metadata) : null,
      ],
    });
  }
}
