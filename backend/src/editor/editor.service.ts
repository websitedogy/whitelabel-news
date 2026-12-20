import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { AuthContext } from '../auth/tenant.middleware.js';
import { DatabaseService } from '../database/database.service.js';
import { R2Service } from '../storage/r2.service.js';
import { TenantQueueService } from '../queues/tenant-queue.service.js';
import { assertCanCreateArticle } from '../subscriptions/subscription-limits.js';
import type {
  CreateArticleCategoryDto,
  CreateDraftArticleDto,
  CreateMediaUploadDto,
  EditorialAssignmentDto,
  RegisterMediaAssetDto,
  UpdateMediaAssetDto,
  UpdateArticleCategoryDto,
  UpdateDraftArticleDto,
} from './editor.dto.js';

@Injectable()
export class EditorService {
  constructor(
    private readonly database: DatabaseService,
    @Optional() private readonly r2Service?: R2Service,
    @Optional() private readonly tenantQueueService?: TenantQueueService,
  ) {}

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
            COALESCE(category_rows.categories, '[]'::json) AS categories,
            COALESCE(author_rows.authors, '[]'::json) AS authors,
            COALESCE(assignment_rows.assignments, '[]'::json) AS assignments
          FROM "Article" a
          LEFT JOIN (
            SELECT id, name, email FROM "User"
          ) author_row ON author_row.id = a."authorId"
          LEFT JOIN LATERAL (
            SELECT json_agg(json_build_object(
                'id', author.id, 'name', author.name, 'email', author.email
              ) ORDER BY aa.position) AS authors
            FROM "ArticleAuthor" aa
            JOIN "User" author ON author.id = aa."userId"
            WHERE aa."articleId" = a.id AND aa."tenantId" = a."tenantId"
          ) author_rows ON TRUE
          LEFT JOIN LATERAL (
            SELECT json_agg(json_build_object(
                'userId', assignment."assignedToUserId",
                'name', assigned.name,
                'role', assignment.role,
                'dueAt', assignment."dueAt"
              ) ORDER BY assignment."createdAt") AS assignments
            FROM "ArticleEditorialAssignment" assignment
            JOIN "User" assigned ON assigned.id = assignment."assignedToUserId"
            WHERE assignment."articleId" = a.id
              AND assignment."tenantId" = a."tenantId"
          ) assignment_rows ON TRUE
          LEFT JOIN LATERAL (
            SELECT json_agg(json_build_object(
                'id', c.id, 'name', c.name, 'slug', c.slug,
                'parentId', c."parentId", 'parentName', parent.name,
                'parentSlug', parent.slug,
                'grandparentName', grandparent.name
              ) ORDER BY COALESCE(parent.name, c.name), c."parentId" NULLS FIRST,
                c.name) AS categories
            FROM "ArticleCategoryAssignment" assignment
            JOIN "ArticleCategory" c
              ON c.id = assignment."categoryId"
              AND c."tenantId" = assignment."tenantId"
            LEFT JOIN "ArticleCategory" parent
              ON parent.id = c."parentId" AND parent."tenantId" = c."tenantId"
            LEFT JOIN "ArticleCategory" grandparent
              ON grandparent.id = parent."parentId"
              AND grandparent."tenantId" = c."tenantId"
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
          COALESCE(category_rows.category_ids, '[]'::json) AS "categoryIds",
          COALESCE(author_rows.author_ids, ARRAY[]::text[]) AS author_ids,
          COALESCE(author_rows.authors, '[]'::json) AS authors,
          COALESCE(assignment_rows.assignments, '[]'::json) AS assignments,
          COALESCE(related_rows.related_ids, ARRAY[]::text[]) AS related_ids
          FROM "Article" a
          LEFT JOIN "User" u ON u.id = a."authorId"
          LEFT JOIN LATERAL (
            SELECT
              json_agg(json_build_object(
                'id', c.id, 'name', c.name, 'slug', c.slug,
                'parentId', c."parentId", 'parentName', parent.name,
                'grandparentName', grandparent.name
              ) ORDER BY COALESCE(parent.name, c.name), c."parentId" NULLS FIRST,
                c.name) AS categories,
              array_agg(c.id ORDER BY c.name) AS category_ids
            FROM "ArticleCategoryAssignment" assignment
            JOIN "ArticleCategory" c
              ON c.id = assignment."categoryId"
              AND c."tenantId" = assignment."tenantId"
            LEFT JOIN "ArticleCategory" parent
              ON parent.id = c."parentId" AND parent."tenantId" = c."tenantId"
            LEFT JOIN "ArticleCategory" grandparent
              ON grandparent.id = parent."parentId"
              AND grandparent."tenantId" = c."tenantId"
            WHERE assignment."articleId" = a.id
              AND assignment."tenantId" = a."tenantId"
          ) category_rows ON TRUE
          LEFT JOIN LATERAL (
            SELECT
              COALESCE(array_agg(aa."userId" ORDER BY aa.position), ARRAY[]::text[]) AS author_ids,
              json_agg(json_build_object(
                'id', author.id, 'name', author.name, 'email', author.email
              ) ORDER BY aa.position) AS authors
            FROM "ArticleAuthor" aa
            JOIN "User" author ON author.id = aa."userId"
            WHERE aa."articleId" = a.id AND aa."tenantId" = a."tenantId"
          ) author_rows ON TRUE
          LEFT JOIN LATERAL (
            SELECT json_agg(json_build_object(
                'userId', assignment."assignedToUserId",
                'name', assigned.name, 'role', assignment.role,
                'dueAt', assignment."dueAt"
              ) ORDER BY assignment."createdAt") AS assignments
            FROM "ArticleEditorialAssignment" assignment
            JOIN "User" assigned ON assigned.id = assignment."assignedToUserId"
            WHERE assignment."articleId" = a.id
              AND assignment."tenantId" = a."tenantId"
          ) assignment_rows ON TRUE
          LEFT JOIN LATERAL (
            SELECT array_agg(related."relatedArticleId") AS related_ids
            FROM "ArticleRelatedArticle" related
            WHERE related."articleId" = a.id AND related."tenantId" = a."tenantId"
          ) related_rows ON TRUE
          WHERE a.id = $1 AND a."tenantId" = $2`,
        values: [articleId, tenantId],
      });
      const article = result.rows[0];
      if (!article) {
        throw new NotFoundException('Article not found in this tenant.');
      }
      return {
        ...article,
        authorIds: article.author_ids ?? [],
        authors: article.authors ?? [],
        assignments: article.assignments ?? [],
        relatedArticleIds: article.related_ids ?? [],
      };
    });
  }

  async getEditorialTeam(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query({
        text: `SELECT u.id, u.name, m.role
          FROM "TenantMembership" m
          JOIN "User" u ON u.id = m."userId"
          WHERE m."tenantId" = $1 AND m.status = 'ACTIVE'
            AND m.role IN ('OWNER', 'ADMIN', 'EDITOR', 'AUTHOR')
          ORDER BY COALESCE(u.name, u.email), u.id`,
        values: [tenantId],
      });
      return result.rows;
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
    const articleId = randomUUID();
    const translationGroupId = dto.translationGroupId?.trim() || randomUUID();
    const authorIds = dto.authorIds ?? [actorUserId];

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      await assertCanCreateArticle(tx, tenantId);
      const duplicateTranslation = await tx.query<{ id: string }>({
        text: `SELECT id FROM "Article"
          WHERE "tenantId" = $1 AND "translationGroupId" = $2
            AND language = $3 LIMIT 1`,
        values: [tenantId, translationGroupId, dto.language ?? 'te'],
      });
      if (duplicateTranslation.rows[0]) {
        throw new ConflictException(
          'A translation for this language already exists.',
        );
      }
      const slug = await this.uniqueSlug(tx, tenantId, baseSlug);
      const result = await tx.query({
        text: `INSERT INTO "Article" (
            id, "tenantId", "authorId", slug, title, summary, subtitle,
            content, "imageUrl", tags, "postType", "seoTitle",
            "metaDescription", "focusKeyword", "isPillarContent",
            status, "publishedAt", "createdAt", "updatedAt", language,
            "translationGroupId", "isBreaking", "socialTitle",
            "socialDescription", "noIndex"
          )
          VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
            $13, $14, $15, $16::"ArticleStatus", $17, NOW(), NOW(),
            $18, $19, $20, $21, $22, $23
          )
          RETURNING *`,
        values: [
          articleId,
          tenantId,
          authorIds[0] ?? actorUserId,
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
          dto.language ?? 'te',
          translationGroupId,
          dto.isBreaking ?? false,
          dto.socialTitle?.trim() || null,
          dto.socialDescription?.trim() || null,
          dto.noIndex ?? false,
        ],
      });
      const created = result.rows[0];
      await this.setArticleAuthors(tx, tenantId, created.id, authorIds);
      await this.setArticleCategories(
        tx,
        tenantId,
        created.id,
        dto.categoryIds ?? [],
      );
      await this.setRelatedArticles(
        tx,
        tenantId,
        created.id,
        dto.relatedArticleIds ?? [],
      );
      await this.setEditorialAssignments(
        tx,
        tenantId,
        created.id,
        actorUserId,
        dto.assignments ?? [],
      );
      await this.createArticleRevision(tx, tenantId, created, actorUserId);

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
      const nextLanguage = dto.language ?? existing.language ?? 'te';
      const nextTranslationGroupId =
        dto.translationGroupId ?? existing.translationGroupId ?? randomUUID();
      const nextAuthorId =
        dto.authorIds !== undefined
          ? dto.authorIds[0] ?? existing.authorId
          : existing.authorId;
      const nextIsBreaking = dto.isBreaking ?? existing.isBreaking ?? false;
      const nextSocialTitle =
        dto.socialTitle !== undefined
          ? dto.socialTitle.trim() || null
          : existing.socialTitle;
      const nextSocialDescription =
        dto.socialDescription !== undefined
          ? dto.socialDescription.trim() || null
          : existing.socialDescription;
      const nextNoIndex = dto.noIndex ?? existing.noIndex ?? false;

      if (
        dto.language !== undefined ||
        dto.translationGroupId !== undefined
      ) {
        const duplicateTranslation = await tx.query<{ id: string }>({
          text: `SELECT id FROM "Article"
            WHERE "tenantId" = $1 AND "translationGroupId" = $2
              AND language = $3 AND id <> $4
            LIMIT 1`,
          values: [
            tenantId,
            nextTranslationGroupId,
            nextLanguage,
            existing.id,
          ],
        });
        if (duplicateTranslation.rows[0]) {
          throw new ConflictException(
            'A translation for this language already exists.',
          );
        }
      }

      await this.createArticleRevision(tx, tenantId, existing, auth.userId);

      const updatedResult = await tx.query({
        text: `UPDATE "Article"
          SET title = $3, summary = $4, subtitle = $5, content = $6,
              "imageUrl" = $7, tags = $8, "postType" = $9, "seoTitle" = $10,
              "metaDescription" = $11, "focusKeyword" = $12,
              "isPillarContent" = $13, slug = $14, "authorId" = $15,
              language = $16, "translationGroupId" = $17,
              "isBreaking" = $18, "socialTitle" = $19,
              "socialDescription" = $20, "noIndex" = $21, "updatedAt" = NOW()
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
          nextAuthorId,
          nextLanguage,
          nextTranslationGroupId,
          nextIsBreaking,
          nextSocialTitle,
          nextSocialDescription,
          nextNoIndex,
        ],
      });
      const updated = updatedResult.rows[0];
      if (dto.authorIds !== undefined) {
        await this.setArticleAuthors(
          tx,
          tenantId,
          existing.id,
          dto.authorIds,
        );
      }
      if (dto.categoryIds !== undefined) {
        await this.setArticleCategories(
          tx,
          tenantId,
          existing.id,
          dto.categoryIds,
        );
      }
      if (dto.relatedArticleIds !== undefined) {
        await this.setRelatedArticles(
          tx,
          tenantId,
          existing.id,
          dto.relatedArticleIds,
        );
      }
      if (dto.assignments !== undefined) {
        await this.setEditorialAssignments(
          tx,
          tenantId,
          existing.id,
          auth.userId,
          dto.assignments,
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

  private async createArticleRevision(
    tx: PoolClient,
    tenantId: string,
    snapshot: Record<string, unknown>,
    actorUserId: string | null,
  ) {
    const [categories, authors, relatedArticles, assignments] =
      await Promise.all([
        tx.query<{ categoryId: string }>({
          text: `SELECT "categoryId" FROM "ArticleCategoryAssignment"
            WHERE "tenantId" = $1 AND "articleId" = $2
            ORDER BY "categoryId"`,
          values: [tenantId, snapshot.id],
        }),
        tx.query<{ userId: string }>({
          text: `SELECT "userId" FROM "ArticleAuthor"
            WHERE "tenantId" = $1 AND "articleId" = $2
            ORDER BY position`,
          values: [tenantId, snapshot.id],
        }),
        tx.query<{ relatedArticleId: string }>({
          text: `SELECT "relatedArticleId" FROM "ArticleRelatedArticle"
            WHERE "tenantId" = $1 AND "articleId" = $2
            ORDER BY "relatedArticleId"`,
          values: [tenantId, snapshot.id],
        }),
        tx.query<{
          userId: string;
          role: 'EDITOR' | 'REVIEWER';
          dueAt: Date | null;
        }>({
          text: `SELECT "assignedToUserId" AS "userId", role, "dueAt"
            FROM "ArticleEditorialAssignment"
            WHERE "tenantId" = $1 AND "articleId" = $2
            ORDER BY "createdAt"`,
          values: [tenantId, snapshot.id],
        }),
      ]);
    const completeSnapshot = {
      ...snapshot,
      categoryIds: categories.rows.map((row) => row.categoryId),
      authorIds: authors.rows.map((row) => row.userId),
      relatedArticleIds: relatedArticles.rows.map((row) => row.relatedArticleId),
      assignments: assignments.rows.map((row) => ({
        userId: row.userId,
        role: row.role,
        dueAt: row.dueAt?.toISOString() ?? null,
      })),
    };
    await tx.query({
      text: `INSERT INTO "ArticleRevision"
          (id, "tenantId", "articleId", snapshot, "createdBy")
        VALUES ($1, $2, $3, $4::jsonb, $5)`,
      values: [
        randomUUID(),
        tenantId,
        snapshot.id,
        JSON.stringify(completeSnapshot),
        actorUserId,
      ],
    });
  }

  private async assertActiveTenantMembers(
    tx: PoolClient,
    tenantId: string,
    userIds: string[],
  ) {
    const uniqueIds = [...new Set(userIds)];
    if (!uniqueIds.length) return uniqueIds;
    const members = await tx.query<{ userId: string }>({
      text: `SELECT "userId" FROM "TenantMembership"
        WHERE "tenantId" = $1 AND "userId" = ANY($2::text[])
          AND status = 'ACTIVE'`,
      values: [tenantId, uniqueIds],
    });
    if (members.rowCount !== uniqueIds.length) {
      throw new NotFoundException(
        'One or more selected newsroom members are unavailable.',
      );
    }
    return uniqueIds;
  }

  private async setArticleAuthors(
    tx: PoolClient,
    tenantId: string,
    articleId: string,
    authorIds: string[],
  ) {
    const uniqueIds = await this.assertActiveTenantMembers(
      tx,
      tenantId,
      authorIds,
    );
    await tx.query({
      text: `DELETE FROM "ArticleAuthor"
        WHERE "tenantId" = $1 AND "articleId" = $2`,
      values: [tenantId, articleId],
    });
    if (uniqueIds.length) {
      await tx.query({
        text: `INSERT INTO "ArticleAuthor" ("tenantId", "articleId", "userId", position)
          SELECT $1, $2, author_id, (ordinality - 1)::int
          FROM unnest($3::text[]) WITH ORDINALITY AS authors(author_id, ordinality)`,
        values: [tenantId, articleId, uniqueIds],
      });
    }
  }

  private async setRelatedArticles(
    tx: PoolClient,
    tenantId: string,
    articleId: string,
    relatedArticleIds: string[],
  ) {
    const uniqueIds = [...new Set(relatedArticleIds)].filter(
      (id) => id !== articleId,
    );
    if (uniqueIds.length) {
      const available = await tx.query<{ id: string }>({
        text: `SELECT id FROM "Article"
          WHERE "tenantId" = $1 AND id = ANY($2::text[])`,
        values: [tenantId, uniqueIds],
      });
      if (available.rowCount !== uniqueIds.length) {
        throw new NotFoundException(
          'One or more related articles are unavailable in this tenant.',
        );
      }
    }
    await tx.query({
      text: `DELETE FROM "ArticleRelatedArticle"
        WHERE "tenantId" = $1 AND "articleId" = $2`,
      values: [tenantId, articleId],
    });
    if (uniqueIds.length) {
      await tx.query({
        text: `INSERT INTO "ArticleRelatedArticle"
            ("tenantId", "articleId", "relatedArticleId")
          SELECT $1, $2, related_id FROM unnest($3::text[]) AS related_id`,
        values: [tenantId, articleId, uniqueIds],
      });
    }
  }

  private async setEditorialAssignments(
    tx: PoolClient,
    tenantId: string,
    articleId: string,
    actorUserId: string,
    assignments: EditorialAssignmentDto[],
  ) {
    const seen = new Set<string>();
    for (const assignment of assignments) {
      const key = `${assignment.userId}:${assignment.role}`;
      if (seen.has(key)) {
        throw new BadRequestException('Duplicate editorial assignment.');
      }
      seen.add(key);
    }
    const userIds = await this.assertActiveTenantMembers(
      tx,
      tenantId,
      assignments.map((assignment) => assignment.userId),
    );
    await this.assertActiveTenantMembers(tx, tenantId, [actorUserId]);
    await tx.query({
      text: `DELETE FROM "ArticleEditorialAssignment"
        WHERE "tenantId" = $1 AND "articleId" = $2`,
      values: [tenantId, articleId],
    });
    const validAssignments = assignments.filter((assignment) =>
      userIds.includes(assignment.userId),
    );
    for (const assignment of validAssignments) {
      await tx.query({
        text: `INSERT INTO "ArticleEditorialAssignment"
            (id, "tenantId", "articleId", "assignedToUserId",
              "assignedByUserId", role, "dueAt")
          VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        values: [
          randomUUID(),
          tenantId,
          articleId,
          assignment.userId,
          actorUserId,
          assignment.role,
          assignment.dueAt ? new Date(assignment.dueAt) : null,
        ],
      });
    }
  }

  async listArticleRevisions(tenantId: string, articleId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const article = await tx.query<{ id: string }>({
        text: `SELECT id FROM "Article" WHERE id = $1 AND "tenantId" = $2`,
        values: [articleId, tenantId],
      });
      if (!article.rows[0]) {
        throw new NotFoundException('Article not found in this tenant.');
      }
      const result = await tx.query({
        text: `SELECT revision.id, revision."createdAt", revision."createdBy",
            revision.snapshot->>'title' AS title,
            revision.snapshot->>'status' AS status,
            u.name AS "createdByName"
          FROM "ArticleRevision" revision
          LEFT JOIN "User" u ON u.id = revision."createdBy"
          WHERE revision."tenantId" = $1 AND revision."articleId" = $2
          ORDER BY revision."createdAt" DESC
          LIMIT 50`,
        values: [tenantId, articleId],
      });
      return result.rows;
    });
  }

  async restoreArticleRevision(
    tenantId: string,
    actorUserId: string,
    articleId: string,
    revisionId: string,
  ) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const [currentResult, revisionResult] = await Promise.all([
        tx.query({
          text: `SELECT * FROM "Article" WHERE id = $1 AND "tenantId" = $2 FOR UPDATE`,
          values: [articleId, tenantId],
        }),
        tx.query<{ snapshot: Record<string, unknown> }>({
          text: `SELECT snapshot FROM "ArticleRevision"
            WHERE id = $1 AND "articleId" = $2 AND "tenantId" = $3`,
          values: [revisionId, articleId, tenantId],
        }),
      ]);
      const current = currentResult.rows[0];
      const snapshot = revisionResult.rows[0]?.snapshot;
      if (!current || !snapshot) {
        throw new NotFoundException('Article revision not found.');
      }
      await this.createArticleRevision(tx, tenantId, current, actorUserId);
      const restoredLanguage =
        typeof snapshot.language === 'string'
          ? snapshot.language
          : current.language;
      const restoredTranslationGroupId =
        typeof snapshot.translationGroupId === 'string'
          ? snapshot.translationGroupId
          : null;
      if (restoredTranslationGroupId) {
        const duplicateTranslation = await tx.query<{ id: string }>({
          text: `SELECT id FROM "Article"
            WHERE "tenantId" = $1 AND "translationGroupId" = $2
              AND language = $3 AND id <> $4
            LIMIT 1`,
          values: [
            tenantId,
            restoredTranslationGroupId,
            restoredLanguage,
            articleId,
          ],
        });
        if (duplicateTranslation.rows[0]) {
          throw new ConflictException(
            'Restoring this revision would create a duplicate translation.',
          );
        }
      }
      const restoredAuthorIds = Array.isArray(snapshot.authorIds)
        ? snapshot.authorIds.filter(
            (id): id is string => typeof id === 'string',
          )
        : [];
      const restoredPrimaryAuthorId =
        restoredAuthorIds[0] ??
        (typeof snapshot.authorId === 'string'
          ? snapshot.authorId
          : current.authorId);
      const slug =
        typeof snapshot.slug === 'string'
          ? await this.uniqueSlug(tx, tenantId, snapshot.slug, articleId)
          : current.slug;
      const result = await tx.query({
        text: `UPDATE "Article" SET
            title = $3, slug = $4, summary = $5, subtitle = $6,
            content = $7, "imageUrl" = $8, tags = $9, "postType" = $10,
            "seoTitle" = $11, "metaDescription" = $12, "focusKeyword" = $13,
            "isPillarContent" = $14, "isBreaking" = $15,
            language = $16, "socialTitle" = $17, "socialDescription" = $18,
            "noIndex" = $19, "authorId" = $20,
            "translationGroupId" = $21, "updatedAt" = NOW()
          WHERE id = $1 AND "tenantId" = $2 RETURNING *`,
        values: [
          articleId,
          tenantId,
          snapshot.title ?? current.title,
          slug,
          snapshot.summary ?? null,
          snapshot.subtitle ?? null,
          snapshot.content ?? null,
          snapshot.imageUrl ?? null,
          snapshot.tags ?? [],
          snapshot.postType ?? current.postType,
          snapshot.seoTitle ?? null,
          snapshot.metaDescription ?? null,
          snapshot.focusKeyword ?? null,
          snapshot.isPillarContent ?? false,
          snapshot.isBreaking ?? false,
          restoredLanguage,
          snapshot.socialTitle ?? null,
          snapshot.socialDescription ?? null,
          snapshot.noIndex ?? false,
          restoredPrimaryAuthorId,
          restoredTranslationGroupId,
        ],
      });
      if (Array.isArray(snapshot.categoryIds)) {
        await this.setArticleCategories(
          tx,
          tenantId,
          articleId,
          snapshot.categoryIds.filter(
            (id): id is string => typeof id === 'string',
          ),
        );
      }
      if (Array.isArray(snapshot.authorIds)) {
        await this.setArticleAuthors(
          tx,
          tenantId,
          articleId,
          restoredAuthorIds,
        );
      }
      if (Array.isArray(snapshot.relatedArticleIds)) {
        await this.setRelatedArticles(
          tx,
          tenantId,
          articleId,
          snapshot.relatedArticleIds.filter(
            (id): id is string => typeof id === 'string',
          ),
        );
      }
      if (Array.isArray(snapshot.assignments)) {
        const restoredAssignments = snapshot.assignments
          .filter(
            (assignment): assignment is EditorialAssignmentDto =>
              typeof assignment === 'object' &&
              assignment !== null &&
              'userId' in assignment &&
              typeof assignment.userId === 'string' &&
              'role' in assignment &&
              (assignment.role === 'EDITOR' ||
                assignment.role === 'REVIEWER'),
          )
          .map((assignment) => ({
            userId: assignment.userId,
            role: assignment.role,
            dueAt:
              'dueAt' in assignment && typeof assignment.dueAt === 'string'
                ? assignment.dueAt
                : undefined,
          }));
        await this.setEditorialAssignments(
          tx,
          tenantId,
          articleId,
          actorUserId,
          restoredAssignments,
        );
      }
      await this.recordAudit(
        tx,
        tenantId,
        actorUserId,
        'ARTICLE_REVISION_RESTORED',
        articleId,
        { revisionId },
      );
      return result.rows[0];
    });
  }

  async scheduleArticle(
    tenantId: string,
    actorUserId: string,
    articleId: string,
    scheduledAt: string,
  ) {
    if (!this.tenantQueueService) {
      throw new ServiceUnavailableException(
        'Article scheduling is not available in this process.',
      );
    }
    const publishTime = new Date(scheduledAt);
    if (!Number.isFinite(publishTime.getTime()) || publishTime <= new Date()) {
      throw new BadRequestException('Scheduled publish time must be in the future.');
    }
    if (publishTime.getTime() > Date.now() + 365 * 24 * 60 * 60 * 1000) {
      throw new BadRequestException(
        'Scheduled publish time cannot be more than one year away.',
      );
    }

    const article = await this.database.withTenantTransaction(
      tenantId,
      async (tx) => {
        const existingResult = await tx.query({
          text: `SELECT * FROM "Article"
            WHERE id = $1 AND "tenantId" = $2 FOR UPDATE`,
          values: [articleId, tenantId],
        });
        const existing = existingResult.rows[0];
        if (!existing) {
          throw new NotFoundException('Article not found in this tenant.');
        }
        if (existing.status !== 'APPROVED') {
          throw new ConflictException(
            'Only approved articles can be scheduled for publication.',
          );
        }
        await this.createArticleRevision(tx, tenantId, existing, actorUserId);
        const updated = await tx.query({
          text: `UPDATE "Article" SET status = 'SCHEDULED',
              "scheduledAt" = $3, "updatedAt" = NOW()
            WHERE id = $1 AND "tenantId" = $2 RETURNING *`,
          values: [articleId, tenantId, publishTime],
        });
        await this.recordAudit(
          tx,
          tenantId,
          actorUserId,
          'ARTICLE_SCHEDULED',
          articleId,
          { scheduledAt: publishTime.toISOString() },
        );
        return updated.rows[0];
      },
    );

    try {
      await this.tenantQueueService.enqueueForTenant(
        'article.publish-scheduled',
        tenantId,
        { articleId, scheduledAt: publishTime.toISOString() },
        actorUserId,
        {
          delay: Math.max(0, publishTime.getTime() - Date.now()),
          jobId: `article-publish-${articleId}-${publishTime.getTime()}`,
        },
      );
    } catch (error) {
      await this.database.withTenantTransaction(tenantId, async (tx) => {
        await tx.query({
          text: `UPDATE "Article" SET status = 'APPROVED', "scheduledAt" = NULL,
              "updatedAt" = NOW()
            WHERE id = $1 AND "tenantId" = $2
              AND status = 'SCHEDULED' AND "scheduledAt" = $3`,
          values: [articleId, tenantId, publishTime],
        });
      });
      throw error;
    }
    return article;
  }

  async cancelArticleSchedule(
    tenantId: string,
    actorUserId: string,
    articleId: string,
  ) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const article = await tx.query({
        text: `SELECT status FROM "Article"
          WHERE id = $1 AND "tenantId" = $2 FOR UPDATE`,
        values: [articleId, tenantId],
      });
      if (!article.rows[0]) {
        throw new NotFoundException('Article not found in this tenant.');
      }
      if (article.rows[0].status !== 'SCHEDULED') {
        throw new ConflictException('Article is not scheduled for publication.');
      }
      const updated = await tx.query({
        text: `UPDATE "Article" SET status = 'APPROVED', "scheduledAt" = NULL,
            "updatedAt" = NOW()
          WHERE id = $1 AND "tenantId" = $2 RETURNING *`,
        values: [articleId, tenantId],
      });
      await this.recordAudit(
        tx,
        tenantId,
        actorUserId,
        'ARTICLE_SCHEDULE_CANCELLED',
        articleId,
      );
      return updated.rows[0];
    });
  }

  async listMediaAssets(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query({
        text: `SELECT id, key, "publicUrl", "fileName", "contentType",
            "sizeBytes", "altText", caption, "uploadedBy", "createdAt", "updatedAt"
          FROM "TenantMediaAsset" WHERE "tenantId" = $1
          ORDER BY "createdAt" DESC LIMIT 200`,
        values: [tenantId],
      });
      return result.rows;
    });
  }

  async createMediaUploadUrl(
    tenantId: string,
    dto: CreateMediaUploadDto,
  ) {
    if (!this.r2Service) {
      throw new ServiceUnavailableException('Media storage is unavailable.');
    }
    const extension = this.mediaExtension(dto.contentType);
    const objectPath = `media/${randomUUID()}${extension}`;
    return this.r2Service.createPresignedUploadUrl(
      tenantId,
      objectPath,
      dto.contentType,
      300,
      dto.fileSize,
    );
  }

  async registerMediaAsset(
    tenantId: string,
    actorUserId: string,
    dto: RegisterMediaAssetDto,
  ) {
    if (!this.r2Service) {
      throw new ServiceUnavailableException('Media storage is unavailable.');
    }
    const key = this.r2Service.assertTenantKeyOwnership(tenantId, dto.key);
    if (!key.startsWith(`tenants/${tenantId}/media/`)) {
      throw new BadRequestException('Media assets must use the tenant media path.');
    }
    await this.r2Service.verifyUploadedObject(
      tenantId,
      key,
      dto.fileSize,
      dto.contentType,
    );
    const publicUrl = this.r2Service.getPublicObjectUrl(tenantId, key);
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query({
        text: `INSERT INTO "TenantMediaAsset"
            (id, "tenantId", key, "publicUrl", "fileName", "contentType",
              "sizeBytes", "altText", caption, "uploadedBy")
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT ("tenantId", key) DO UPDATE SET
            "fileName" = EXCLUDED."fileName",
            "contentType" = EXCLUDED."contentType",
            "sizeBytes" = EXCLUDED."sizeBytes",
            "altText" = EXCLUDED."altText",
            caption = EXCLUDED.caption,
            "updatedAt" = NOW()
          RETURNING id, key, "publicUrl", "fileName", "contentType",
            "sizeBytes", "altText", caption, "uploadedBy", "createdAt", "updatedAt"`,
        values: [
          randomUUID(),
          tenantId,
          key,
          publicUrl,
          dto.fileName.trim(),
          dto.contentType,
          dto.fileSize,
          dto.altText?.trim() ?? '',
          dto.caption?.trim() ?? '',
          actorUserId,
        ],
      });
      return result.rows[0];
    });
  }

  async updateMediaAsset(
    tenantId: string,
    mediaId: string,
    dto: UpdateMediaAssetDto,
  ) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query({
        text: `UPDATE "TenantMediaAsset" SET
            "altText" = COALESCE($3, "altText"),
            caption = COALESCE($4, caption), "updatedAt" = NOW()
          WHERE id = $1 AND "tenantId" = $2
          RETURNING id, key, "publicUrl", "fileName", "contentType",
            "sizeBytes", "altText", caption, "uploadedBy", "createdAt", "updatedAt"`,
        values: [
          mediaId,
          tenantId,
          dto.altText === undefined ? null : dto.altText.trim(),
          dto.caption === undefined ? null : dto.caption.trim(),
        ],
      });
      if (!result.rows[0]) {
        throw new NotFoundException('Media asset not found in this tenant.');
      }
      return result.rows[0];
    });
  }

  async deleteMediaAsset(tenantId: string, mediaId: string) {
    if (!this.r2Service) {
      throw new ServiceUnavailableException('Media storage is unavailable.');
    }
    const storage = this.r2Service;
    const asset = await this.database.withTenantTransaction(
      tenantId,
      async (tx) => {
        const result = await tx.query<{ key: string }>({
          text: `SELECT key FROM "TenantMediaAsset"
            WHERE id = $1 AND "tenantId" = $2`,
          values: [mediaId, tenantId],
        });
        if (!result.rows[0]) {
          throw new NotFoundException('Media asset not found in this tenant.');
        }
        return result.rows[0];
      },
    );
    await storage.deleteObject(tenantId, asset.key);
    await this.database.withTenantTransaction(tenantId, async (tx) => {
      await tx.query({
        text: `DELETE FROM "TenantMediaAsset" WHERE id = $1 AND "tenantId" = $2`,
        values: [mediaId, tenantId],
      });
    });
    return { deleted: true, id: mediaId };
  }

  private mediaExtension(contentType: string) {
    const extensions: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/avif': '.avif',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
    };
    const extension = extensions[contentType];
    if (!extension) {
      throw new BadRequestException('Unsupported media content type.');
    }
    return extension;
  }

  async listCategories(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query({
        text: `SELECT c.id, c.name, c.slug, c."parentId", c."regionLevel",
            parent.name AS "parentName",
            grandparent.name AS "grandparentName", c."createdAt",
            (WITH RECURSIVE category_tree(id) AS (
              SELECT c.id
              UNION ALL
              SELECT child.id FROM "ArticleCategory" child
              JOIN category_tree parent ON child."parentId" = parent.id
              WHERE child."tenantId" = c."tenantId"
            )
            SELECT COUNT(DISTINCT assignment."articleId")::int
              FROM "ArticleCategoryAssignment" assignment
              WHERE assignment."tenantId" = c."tenantId"
                AND assignment."categoryId" IN (SELECT id FROM category_tree)
            ) AS "articleCount",
            (SELECT COUNT(*)::int FROM "ArticleCategory" child
              WHERE child."tenantId" = c."tenantId"
                AND child."parentId" = c.id) AS "childCount"
          FROM "ArticleCategory" c
          LEFT JOIN "ArticleCategory" parent
            ON parent.id = c."parentId" AND parent."tenantId" = c."tenantId"
          LEFT JOIN "ArticleCategory" grandparent
            ON grandparent.id = parent."parentId"
            AND grandparent."tenantId" = c."tenantId"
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
      const regionLevel = dto.regionLevel ?? 'GENERAL';
      this.assertCategoryRegionLevel(parent?.regionLevel ?? null, regionLevel);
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
            (id, "tenantId", name, slug, "parentId", "regionLevel",
              "createdAt", "updatedAt")
          VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
          RETURNING id, name, slug, "parentId", "regionLevel", "createdAt"`,
        values: [
          randomUUID(),
          tenantId,
          name,
          slug,
          parent?.id ?? null,
          regionLevel,
        ],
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
        regionLevel: 'GENERAL' | 'DISTRICT' | 'MANDAL' | 'VILLAGE';
      }>({
        text: `SELECT id, name, slug, "parentId", "regionLevel"
          FROM "ArticleCategory"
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
      const regionLevel = dto.regionLevel ?? existing.regionLevel;
      this.assertCategoryRegionLevel(parent?.regionLevel ?? null, regionLevel);
      const children = await tx.query<{
        regionLevel: 'GENERAL' | 'DISTRICT' | 'MANDAL' | 'VILLAGE';
      }>({
        text: `SELECT "regionLevel" FROM "ArticleCategory"
          WHERE "tenantId" = $1 AND "parentId" = $2`,
        values: [tenantId, categoryId],
      });
      for (const child of children.rows) {
        this.assertCategoryRegionLevel(regionLevel, child.regionLevel);
      }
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
          SET name = $3, slug = $4, "parentId" = $5,
              "regionLevel" = $6, "updatedAt" = NOW()
          WHERE id = $1 AND "tenantId" = $2
          RETURNING id, name, slug, "parentId", "regionLevel", "createdAt"`,
        values: [
          categoryId,
          tenantId,
          name,
          slug,
          parent?.id ?? null,
          regionLevel,
        ],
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
  ): Promise<{
    id: string;
    name: string;
    regionLevel: 'GENERAL' | 'DISTRICT' | 'MANDAL' | 'VILLAGE';
  } | null> {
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
      regionLevel: 'GENERAL' | 'DISTRICT' | 'MANDAL' | 'VILLAGE';
    }>({
      text: `SELECT id, name, "parentId", "regionLevel"
        FROM "ArticleCategory"
        WHERE id = $1 AND "tenantId" = $2`,
      values: [parentId, tenantId],
    });
    const parent = parentResult.rows[0];
    if (!parent) {
      throw new NotFoundException('Parent category not found in this tenant.');
    }
    const ancestry = await tx.query<{ depth: number }>({
      text: `WITH RECURSIVE ancestry(id, "parentId", depth, path) AS (
          SELECT id, "parentId", 1, ARRAY[id]
          FROM "ArticleCategory"
          WHERE id = $1 AND "tenantId" = $2
          UNION ALL
          SELECT parent.id, parent."parentId", ancestry.depth + 1,
              ancestry.path || parent.id
          FROM "ArticleCategory" parent
          JOIN ancestry ON parent.id = ancestry."parentId"
            AND parent."tenantId" = $2
          WHERE NOT parent.id = ANY(ancestry.path)
        )
        SELECT MAX(depth)::int AS depth FROM ancestry`,
      values: [parentId, tenantId],
    });
    if ((ancestry.rows[0]?.depth ?? 0) >= 3) {
      throw new BadRequestException(
        'Categories can be nested no more than three levels deep.',
      );
    }

    if (categoryId) {
      const descendantResult = await tx.query<{ id: string }>({
        text: `WITH RECURSIVE descendants(id) AS (
            SELECT id FROM "ArticleCategory"
            WHERE "tenantId" = $1 AND "parentId" = $2
            UNION ALL
            SELECT child.id FROM "ArticleCategory" child
            JOIN descendants parent ON child."parentId" = parent.id
            WHERE child."tenantId" = $1
          )
          SELECT id FROM descendants WHERE id = $3 LIMIT 1`,
        values: [tenantId, categoryId, parentId],
      });
      if (descendantResult.rows[0]) {
        throw new BadRequestException(
          'A category cannot be moved below one of its own children.',
        );
      }
    }
    return {
      id: parent.id,
      name: parent.name,
      regionLevel: parent.regionLevel,
    };
  }

  private assertCategoryRegionLevel(
    parentLevel: 'GENERAL' | 'DISTRICT' | 'MANDAL' | 'VILLAGE' | null,
    childLevel: 'GENERAL' | 'DISTRICT' | 'MANDAL' | 'VILLAGE',
  ) {
    const allowedLevels: Record<
      'GENERAL' | 'DISTRICT' | 'MANDAL' | 'VILLAGE',
      ('GENERAL' | 'DISTRICT' | 'MANDAL' | 'VILLAGE')[]
    > = {
      GENERAL: ['GENERAL'],
      DISTRICT: ['MANDAL'],
      MANDAL: ['VILLAGE'],
      VILLAGE: [],
    };
    const isValidRoot = childLevel === 'GENERAL' || childLevel === 'DISTRICT';
    if (
      (parentLevel === null && !isValidRoot) ||
      (parentLevel !== null && !allowedLevels[parentLevel].includes(childLevel))
    ) {
      throw new BadRequestException(
        'Regional categories must follow district, mandal, and village levels.',
      );
    }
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
    action: 'REVIEW' | 'APPROVE' | 'REJECT' | 'PUBLISH' | 'UNPUBLISH',
    allowDirectPublish = false,
  ) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const existingResult = await tx.query({
        text: `SELECT * FROM "Article"
          WHERE id = $1 AND "tenantId" = $2 FOR UPDATE`,
        values: [articleId, tenantId],
      });
      const existing = existingResult.rows[0];
      if (!existing) {
        throw new NotFoundException('Article not found in this tenant.');
      }

      const allowedSourceStatuses: Record<
        typeof action,
        string[]
      > = {
        REVIEW: ['DRAFT'],
        APPROVE: ['IN_REVIEW'],
        REJECT: ['IN_REVIEW'],
        PUBLISH: allowDirectPublish
          ? ['DRAFT', 'APPROVED', 'PUBLISHED']
          : ['APPROVED'],
        UNPUBLISH: ['PUBLISHED'],
      };
      if (!allowedSourceStatuses[action].includes(existing.status)) {
        throw new ConflictException(
          `Cannot ${action.toLowerCase()} an article in ${existing.status} status.`,
        );
      }

      const nextStatus: string =
        action === 'REVIEW'
          ? 'IN_REVIEW'
          : action === 'APPROVE'
            ? 'APPROVED'
            : action === 'REJECT'
              ? 'DRAFT'
              : action === 'UNPUBLISH'
                ? 'DRAFT'
                : 'PUBLISHED';

      const updatedResult = await tx.query({
        text: `UPDATE "Article"
          SET status = $3::"ArticleStatus",
              "submittedAt" = CASE WHEN $3 = 'IN_REVIEW' THEN NOW()
                WHEN $3 = 'DRAFT' THEN NULL ELSE "submittedAt" END,
              "approvedAt" = CASE WHEN $3 = 'APPROVED' THEN NOW()
                WHEN $3 = 'DRAFT' THEN NULL ELSE "approvedAt" END,
              "approvedBy" = CASE WHEN $3 = 'APPROVED' THEN $5
                WHEN $3 = 'DRAFT' THEN NULL ELSE "approvedBy" END,
              "publishedAt" = CASE WHEN $3 = 'PUBLISHED'
                THEN COALESCE("publishedAt", $4)
                WHEN $3 = 'DRAFT' AND $6 = 'PUBLISHED' THEN NULL
                ELSE "publishedAt" END,
              "updatedAt" = NOW()
          WHERE id = $1 AND "tenantId" = $2 RETURNING *`,
        values: [
          existing.id,
          tenantId,
          nextStatus,
          nextStatus === 'PUBLISHED' ? new Date() : null,
          actorUserId,
          existing.status,
        ],
      });
      const updated = updatedResult.rows[0];
      await this.createArticleRevision(tx, tenantId, existing, actorUserId);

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
