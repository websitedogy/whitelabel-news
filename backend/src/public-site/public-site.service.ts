import { Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service.js';
import {
  DEFAULT_HOMEPAGE_LAYOUT,
  type HomepageLayoutConfig,
  type HomepageLocale,
  type HomepageWidgetConfig,
  type PageBuilderCanvasConfig,
} from '../homepage-layout/homepage-layout.config.js';
import { sanitizeTenantCss } from '../tenant-admin/tenant-css-sanitizer.js';
import { sanitizeWidgetSettings } from '../tenant-admin/widget-settings-sanitizer.js';
import type { TenantWebsiteConfig } from '../tenant-admin/website-config.service.js';

@Injectable()
export class PublicSiteService {
  constructor(private readonly database: DatabaseService) {}

  private async requireActiveTenant(tx: PoolClient, tenantId: string) {
    const tenantResult = await tx.query<{
      id: string;
      name: string;
      organizationName: string | null;
      logoUrl: string | null;
      status: string;
    }>({
      text: `SELECT id, name, "organizationName", "logoUrl", status
        FROM "Tenant" WHERE id = $1`,
      values: [tenantId],
    });
    const tenant = tenantResult.rows[0];
    if (!tenant || tenant.status !== 'ACTIVE') {
      throw new NotFoundException('Public tenant site was not found.');
    }
    return {
      name: tenant.name,
      organizationName: tenant.organizationName,
      logoUrl: tenant.logoUrl,
    };
  }

  private async getHomepageLayout(
    tx: PoolClient,
    tenantId: string,
  ): Promise<HomepageLayoutConfig> {
    const result = await tx.query<{
      themeId: HomepageLayoutConfig['themeId'];
      locale: HomepageLocale;
      widgets: HomepageWidgetConfig[];
      breakingStories: string[];
      canvasLayout: PageBuilderCanvasConfig;
      publishedCanvasLayout: PageBuilderCanvasConfig;
    }>({
      text: `SELECT "themeId", locale, widgets, "breakingStories",
          "canvasLayout", "publishedCanvasLayout"
        FROM "TenantHomepageConfig" WHERE "tenantId" = $1`,
      values: [tenantId],
    });
    const stored = result.rows[0];
    return stored
      ? {
          themeId: stored.themeId,
          locale: stored.locale,
          widgets: stored.widgets,
          breakingStories: stored.breakingStories ?? [],
          publishedCanvas:
            stored.publishedCanvasLayout
              ? {
                  ...stored.publishedCanvasLayout,
                  customCss: sanitizeTenantCss(
                    stored.publishedCanvasLayout.customCss,
                  ),
                  rows: stored.publishedCanvasLayout.rows.map((row) => ({
                    ...row,
                    columns: row.columns.map((column) => ({
                      ...column,
                      widgets: column.widgets.map((widget) =>
                        sanitizeWidgetSettings(widget),
                      ),
                    })),
                  })),
                }
              : { rows: [], customCss: '' },
        }
      : {
          ...DEFAULT_HOMEPAGE_LAYOUT,
          widgets: DEFAULT_HOMEPAGE_LAYOUT.widgets.map((widget) => ({
            ...widget,
          })),
        };
  }

  async getHomepage(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const tenant = await this.requireActiveTenant(tx, tenantId);
      const homepageLayout = await this.getHomepageLayout(tx, tenantId);
      const websiteResult = await tx.query<TenantWebsiteConfig>({
        text: `SELECT seo, menus, pages, ads, addons, "updatedAt"
          FROM "TenantWebsiteConfig" WHERE "tenantId" = $1`,
        values: [tenantId],
      });
      const websiteConfig = websiteResult.rows[0] ?? {
        seo: {},
        menus: [],
        pages: [],
        ads: [],
        addons: [],
        updatedAt: null,
      };

      const articles = await tx.query({
        text: `SELECT a.id, a.slug, a.title, a.summary, a.subtitle, a.content,
            a."imageUrl", a.tags, a."postType", a."seoTitle",
            a."metaDescription", a."publishedAt", a."createdAt",
            u.name AS "authorName",
            COALESCE(category_rows.categories, '[]'::json) AS categories
          FROM "Article" a
          LEFT JOIN "User" u ON u.id = a."authorId"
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
          WHERE a."tenantId" = $1 AND a.status = 'PUBLISHED'
          ORDER BY COALESCE(a."publishedAt", a."createdAt") DESC
          LIMIT 30`,
        values: [tenantId],
      });

      return {
        tenant: {
          ...tenant,
          themeId: homepageLayout.themeId,
          locale: homepageLayout.locale,
        },
        homepageLayout,
        websiteConfig,
        articles: articles.rows,
      };
    });
  }

  async getArticleBySlug(tenantId: string, slug: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const tenant = await this.requireActiveTenant(tx, tenantId);
      const homepageLayout = await this.getHomepageLayout(tx, tenantId);

      const result = await tx.query({
        text: `SELECT a.id, a.slug, a.title, a.summary, a.subtitle, a.content,
            a."imageUrl", a.tags, a."postType", a."seoTitle",
            a."metaDescription", a."focusKeyword", a."isPillarContent",
            a."publishedAt", a."createdAt", u.name AS "authorName",
            COALESCE(category_rows.categories, '[]'::json) AS categories
          FROM "Article" a
          LEFT JOIN "User" u ON u.id = a."authorId"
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
          WHERE a."tenantId" = $1 AND a.slug = $2 AND a.status = 'PUBLISHED'
          LIMIT 1`,
        values: [tenantId, slug],
      });
      const article = result.rows[0];
      if (!article) {
        throw new NotFoundException('Published article not found.');
      }

      return {
        tenant: {
          ...tenant,
          themeId: homepageLayout.themeId,
          locale: homepageLayout.locale,
        },
        article,
      };
    });
  }
}
