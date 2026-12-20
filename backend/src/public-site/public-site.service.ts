import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import {
  getEffectiveAdPlacements,
  sanitizeTenantAds,
  type TenantAdSlot,
} from '../ads/ad-config.js';
import { AddonsService } from '../addons/addons.service.js';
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
import { normalizeTenantSeoSettings } from './seo-settings.js';

@Injectable()
export class PublicSiteService {
  constructor(
    private readonly database: DatabaseService,
    private readonly addonsService: AddonsService,
  ) {}

  private async getPublicAds(
    tx: PoolClient,
    tenantId: string,
  ): Promise<TenantAdSlot[]> {
    const result = await tx.query<{ ads: Record<string, unknown>[] }>({
      text: `SELECT ads FROM "TenantWebsiteConfig" WHERE "tenantId" = $1`,
      values: [tenantId],
    });
    const allowedPlacements = await getEffectiveAdPlacements(tx, tenantId);
    return sanitizeTenantAds(
      result.rows[0]?.ads ?? [],
      allowedPlacements,
      true,
    );
  }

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

  private async getCanonicalBaseUrl(
    tx: PoolClient,
    tenantId: string,
    fallbackHost?: string | null,
  ): Promise<string | null> {
    const result = await tx.query<{ domain: string }>({
      text: `SELECT domain FROM "TenantDomain"
        WHERE "tenantId" = $1 AND type = 'CUSTOM' AND "isPrimary" = TRUE
          AND status = 'ACTIVE' AND "verificationStatus" = 'VERIFIED'
          AND "routingStatus" = 'READY' AND "sslStatus" = 'ACTIVE'
          AND "expiresAt" > NOW()
        LIMIT 1`,
      values: [tenantId],
    });
    const domain = result.rows[0]?.domain ?? fallbackHost;
    if (!domain) return null;
    try {
      const url = new URL(`https://${domain}`);
      if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
        return null;
      }
      return url.origin;
    } catch {
      return null;
    }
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

  async getHomepage(tenantId: string, requestHost?: string | null) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const tenant = await this.requireActiveTenant(tx, tenantId);
      const canonicalBaseUrl = await this.getCanonicalBaseUrl(
        tx,
        tenantId,
        requestHost,
      );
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
      websiteConfig.seo = { ...normalizeTenantSeoSettings(websiteConfig.seo) };
      websiteConfig.ads = await this.getPublicAds(tx, tenantId);
      websiteConfig.addons = await this.addonsService.getPublicAddons(tx, tenantId);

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
          WHERE a."tenantId" = $1 AND a.status = 'PUBLISHED'
          ORDER BY COALESCE(a."publishedAt", a."createdAt") DESC
          LIMIT 30`,
        values: [tenantId],
      });

      return {
        tenant: {
          ...tenant,
          canonicalBaseUrl,
          themeId: homepageLayout.themeId,
          locale: homepageLayout.locale,
        },
        homepageLayout,
        websiteConfig,
        articles: articles.rows,
      };
    });
  }

  async getArticleBySlug(
    tenantId: string,
    slug: string,
    requestHost?: string | null,
  ) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const tenant = await this.requireActiveTenant(tx, tenantId);
      const canonicalBaseUrl = await this.getCanonicalBaseUrl(
        tx,
        tenantId,
        requestHost,
      );
      const homepageLayout = await this.getHomepageLayout(tx, tenantId);
      const ads = await this.getPublicAds(tx, tenantId);
      const configResult = await tx.query<{ seo: unknown }>({
        text: `SELECT seo FROM "TenantWebsiteConfig" WHERE "tenantId" = $1`,
        values: [tenantId],
      });

      const result = await tx.query({
        text: `SELECT a.id, a.slug, a.title, a.summary, a.subtitle, a.content,
            a."imageUrl", a.tags, a."postType", a."seoTitle",
            a."metaDescription", a."focusKeyword", a."isPillarContent",
            a.language, a."translationGroupId", a."socialTitle",
            a."socialDescription", a."noIndex", a."isBreaking",
            a."publishedAt", a."createdAt", a."updatedAt",
            u.name AS "authorName",
            COALESCE(category_rows.categories, '[]'::json) AS categories,
            COALESCE(author_rows.authors, '[]'::json) AS authors,
            COALESCE(related_rows.related_articles, '[]'::json) AS "relatedArticles",
            COALESCE(translation_rows.translations, '[]'::json) AS translations
          FROM "Article" a
          LEFT JOIN "User" u ON u.id = a."authorId"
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
          LEFT JOIN LATERAL (
            SELECT json_agg(json_build_object(
                'id', author.id, 'name', author.name
              ) ORDER BY aa.position) AS authors
            FROM "ArticleAuthor" aa
            JOIN "User" author ON author.id = aa."userId"
            WHERE aa."articleId" = a.id AND aa."tenantId" = a."tenantId"
          ) author_rows ON TRUE
          LEFT JOIN LATERAL (
            SELECT json_agg(json_build_object(
                'id', related_article.id,
                'slug', related_article.slug,
                'title', related_article.title,
                'summary', related_article.summary,
                'imageUrl', related_article."imageUrl"
              ) ORDER BY related_article."publishedAt" DESC NULLS LAST)
              AS related_articles
            FROM "ArticleRelatedArticle" related
            JOIN "Article" related_article
              ON related_article.id = related."relatedArticleId"
              AND related_article."tenantId" = related."tenantId"
            WHERE related."articleId" = a.id
              AND related."tenantId" = a."tenantId"
              AND related_article.status = 'PUBLISHED'
          ) related_rows ON TRUE
          LEFT JOIN LATERAL (
            SELECT json_agg(json_build_object(
                'id', translation.id,
                'slug', translation.slug,
                'language', translation.language
              ) ORDER BY translation.language) AS translations
            FROM "Article" translation
            WHERE translation."tenantId" = a."tenantId"
              AND translation."translationGroupId" = a."translationGroupId"
              AND translation.id <> a.id
              AND translation.status = 'PUBLISHED'
          ) translation_rows ON TRUE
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
          canonicalBaseUrl,
          themeId: homepageLayout.themeId,
          locale: homepageLayout.locale,
        },
        article,
        websiteConfig: {
          ads,
          seo: normalizeTenantSeoSettings(configResult.rows[0]?.seo),
        },
      };
    });
  }

  async getSeoResources(tenantId: string, requestHost?: string | null) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const tenant = await this.requireActiveTenant(tx, tenantId);
      const canonicalBaseUrl = await this.getCanonicalBaseUrl(
        tx,
        tenantId,
        requestHost,
      );
      const [layout, config, articles, rssArticles] = await Promise.all([
        this.getHomepageLayout(tx, tenantId),
        tx.query<{ seo: unknown; pages: unknown }>({
          text: `SELECT seo, pages FROM "TenantWebsiteConfig" WHERE "tenantId" = $1`,
          values: [tenantId],
        }),
        tx.query({
          text: `SELECT slug, "noIndex",
              "publishedAt", "updatedAt"
            FROM "Article"
            WHERE "tenantId" = $1 AND status = 'PUBLISHED'
            ORDER BY "publishedAt" DESC NULLS LAST, "createdAt" DESC
            LIMIT 50000`,
          values: [tenantId],
        }),
        tx.query({
          text: `SELECT slug, title, summary, "publishedAt"
            FROM "Article"
            WHERE "tenantId" = $1 AND status = 'PUBLISHED'
            ORDER BY "publishedAt" DESC NULLS LAST, "createdAt" DESC
            LIMIT 50`,
          values: [tenantId],
        }),
      ]);
      const seo = normalizeTenantSeoSettings(config.rows[0]?.seo);
      const newsArticles = seo.newsSitemapEnabled
        ? await tx.query({
            text: `SELECT slug, title, language, "publishedAt"
              FROM "Article"
              WHERE "tenantId" = $1 AND status = 'PUBLISHED'
                AND "noIndex" = FALSE
                AND "publishedAt" >= NOW() - INTERVAL '48 hours'
              ORDER BY "publishedAt" DESC
              LIMIT 1000`,
            values: [tenantId],
          })
        : { rows: [] };
      const pageRecords = Array.isArray(config.rows[0]?.pages)
        ? config.rows[0].pages
        : [];
      const reservedPageSlugs = new Set([
        'admin',
        'api',
        'articles',
        'news-sitemap.xml',
        'robots.txt',
        'rss.xml',
        'sitemap.xml',
      ]);
      const pages = pageRecords.flatMap((item) => {
        if (
          typeof item !== 'object' ||
          item === null ||
          Array.isArray(item)
        ) {
          return [];
        }
        const page = item as Record<string, unknown>;
        if (
          page.status !== 'PUBLISHED' ||
          !['static', 'contact', 'about'].includes(String(page.targetType))
        ) {
          return [];
        }
        const slug =
          typeof page.slug === 'string' ? page.slug : page.targetId;
        if (
          typeof slug !== 'string' ||
          !/^[a-z0-9][a-z0-9-]{0,199}$/i.test(slug) ||
          reservedPageSlugs.has(slug.toLowerCase())
        ) {
          return [];
        }
        return [
          {
            slug,
            title:
              typeof page.title === 'string' ? page.title.slice(0, 200) : slug,
          },
        ];
      });
      return {
        tenant: {
          name: tenant.name,
          canonicalBaseUrl,
          locale: layout.locale,
        },
        seo,
        articles: articles.rows,
        rssArticles: rssArticles.rows,
        newsArticles: newsArticles.rows,
        pages,
      };
    });
  }

  async trackAdEvent(
    tenantId: string,
    adId: string,
    eventType: 'IMPRESSION' | 'CLICK',
  ) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(adId)) {
      throw new BadRequestException('Invalid advertisement ID.');
    }
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      await this.requireActiveTenant(tx, tenantId);
      const ads = await this.getPublicAds(tx, tenantId);
      const slot = ads.find((candidate) => candidate.id === adId);
      if (!slot || (eventType === 'CLICK' && !slot.linkUrl)) {
        throw new NotFoundException('Active advertisement was not found.');
      }
      await tx.query({
        text: `INSERT INTO "TenantAdEvent" ("tenantId", "slotId", placement, "eventType")
          VALUES ($1, $2, $3, $4)`,
        values: [tenantId, slot.id, slot.placement, eventType],
      });
      return { recorded: true };
    });
  }
}
