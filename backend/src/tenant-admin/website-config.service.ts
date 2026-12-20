import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { AuditService } from '../auth/audit.service.js';
import {
  AD_PLACEMENTS,
  getEffectiveAdPlacements,
  sanitizeTenantAds,
} from '../ads/ad-config.js';
import type { PoolClient } from 'pg';
import type { UpdateWebsiteConfigDto } from './website-config.dto.js';
import { validateAndSanitizeCanvas } from './canvas-validation.js';
import type { PageBuilderCanvasConfig } from '../homepage-layout/homepage-layout.config.js';
import {
  normalizeTenantSeoSettings,
  validateTenantSeoSettingsPatch,
} from '../public-site/seo-settings.js';

export interface TenantWebsiteConfig {
  seo: Record<string, unknown>;
  menus: Record<string, unknown>[];
  pages: Record<string, unknown>[];
  ads: Record<string, unknown>[];
  allowedAdPlacements: string[];
  addons: Record<string, unknown>[];
  updatedAt: Date | null;
  canonicalBaseUrl?: string | null;
}

@Injectable()
export class WebsiteConfigService {
  constructor(
    private readonly database: DatabaseService,
    private readonly auditService: AuditService,
  ) {}

  async getConfig(tenantId: string): Promise<TenantWebsiteConfig> {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query<{
        seo: Record<string, unknown>;
        menus: Record<string, unknown>[];
        pages: Record<string, unknown>[];
        ads: Record<string, unknown>[];
        addons: Record<string, unknown>[];
        updatedAt: Date | null;
      }>({
        text: `SELECT seo, menus, pages, ads, addons, "updatedAt"
          FROM "TenantWebsiteConfig" WHERE "tenantId" = $1`,
        values: [tenantId],
      });
      const stored = result.rows[0];
      const domainResult = await tx.query<{ domain: string }>({
        text: `SELECT domain FROM "TenantDomain"
          WHERE "tenantId" = $1 AND type = 'CUSTOM' AND "isPrimary" = TRUE
            AND status = 'ACTIVE' AND "verificationStatus" = 'VERIFIED'
            AND "routingStatus" = 'READY' AND "sslStatus" = 'ACTIVE'
            AND "expiresAt" > NOW()
          LIMIT 1`,
        values: [tenantId],
      });
      const canonicalBaseUrl = domainResult.rows[0]?.domain
        ? `https://${domainResult.rows[0].domain}`
        : null;
      return {
        ...(stored ?? {
        seo: {},
        menus: [],
        pages: [],
        ads: [],
        addons: [],
        updatedAt: null,
        }),
        seo: { ...normalizeTenantSeoSettings(stored?.seo) },
        allowedAdPlacements: await getEffectiveAdPlacements(tx, tenantId),
        canonicalBaseUrl,
      };
    });
  }

  async updateConfig(
    tenantId: string,
    actorUserId: string,
    dto: UpdateWebsiteConfigDto,
  ): Promise<TenantWebsiteConfig> {
    if (
      dto.pages?.some(
        (page) =>
          typeof page.targetType === 'string' ||
          page.draftCanvas !== undefined ||
          page.publishedCanvas !== undefined,
      )
    ) {
      throw new BadRequestException(
        'Visual pages must be updated through the visual page builder.',
      );
    }

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      await tx.query({
        text: `INSERT INTO "TenantWebsiteConfig" ("tenantId")
          VALUES ($1) ON CONFLICT ("tenantId") DO NOTHING`,
        values: [tenantId],
      });
      const currentResult = await tx.query<{
        seo: Record<string, unknown>;
        menus: Record<string, unknown>[];
        pages: Record<string, unknown>[];
        ads: Record<string, unknown>[];
        addons: Record<string, unknown>[];
      }>({
        text: `SELECT seo, menus, pages, ads, addons
          FROM "TenantWebsiteConfig" WHERE "tenantId" = $1 FOR UPDATE`,
        values: [tenantId],
      });
      const existing = currentResult.rows[0];
      if (!existing) {
        throw new NotFoundException('Website configuration not found.');
      }
      const allowedAdPlacements = await getEffectiveAdPlacements(tx, tenantId);
      let nextAds = existing.ads;
      if (dto.ads !== undefined) {
        const submittedAds = sanitizeTenantAds(dto.ads, allowedAdPlacements);
        const submittedIds = new Set(submittedAds.map((slot) => slot.id));
        const existingAds = sanitizeTenantAds(existing.ads, AD_PLACEMENTS);
        const retainedRestrictedAds = existingAds.filter(
          (slot) =>
            !allowedAdPlacements.includes(slot.placement) &&
            !submittedIds.has(slot.id),
        );
        nextAds = [...submittedAds, ...retainedRestrictedAds];
      }
      const visualPages = existing.pages.filter(
        (page) =>
          typeof page.targetType === 'string' &&
          typeof page.targetId === 'string' &&
          (page.draftCanvas !== undefined ||
            page.publishedCanvas !== undefined),
      );
      let nextSeo: Record<string, unknown> = {
        ...normalizeTenantSeoSettings(existing.seo),
      };
      if (dto.seo !== undefined) {
        const mergedSeo: Record<string, unknown> = Object.assign(
          {},
          normalizeTenantSeoSettings(existing.seo),
          Object.fromEntries(Object.entries(dto.seo)),
        );
        validateTenantSeoSettingsPatch(mergedSeo);
        nextSeo = { ...normalizeTenantSeoSettings(mergedSeo) };
      }
      const next = {
        seo: nextSeo,
        menus: dto.menus ?? existing.menus,
        pages:
          dto.pages === undefined
            ? existing.pages
            : [...dto.pages, ...visualPages],
        ads: nextAds,
        addons: existing.addons,
      };
      const result = await tx.query<{
        seo: Record<string, unknown>;
        menus: Record<string, unknown>[];
        pages: Record<string, unknown>[];
        ads: Record<string, unknown>[];
        addons: Record<string, unknown>[];
        updatedAt: Date;
      }>({
        text: `UPDATE "TenantWebsiteConfig"
          SET seo = $2::jsonb,
              menus = $3::jsonb,
              pages = $4::jsonb,
              ads = $5::jsonb,
              addons = $6::jsonb,
              "updatedBy" = $7,
              "updatedAt" = NOW()
          WHERE "tenantId" = $1
          RETURNING seo, menus, pages, ads, addons, "updatedAt"`,
        values: [
          tenantId,
          JSON.stringify(next.seo),
          JSON.stringify(next.menus),
          JSON.stringify(next.pages),
          JSON.stringify(next.ads),
          JSON.stringify(next.addons),
          actorUserId,
        ],
      });
      const stored = result.rows[0];
      if (!stored) throw new NotFoundException('Website configuration not found.');
      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'TENANT_WEBSITE_CONFIG_UPDATED',
          targetType: 'TenantWebsiteConfig',
          targetId: tenantId,
          metadata: {
            pagesCount: next.pages.length,
            menusCount: next.menus.length,
            adsCount: next.ads.length,
            addonsCount: next.addons.length,
          },
        },
        tx,
      );
      return { ...stored, allowedAdPlacements };
    });
  }

  async getAdReport(tenantId: string, days: number) {
    if (![7, 30, 90].includes(days)) {
      throw new BadRequestException('Report period must be 7, 30, or 90 days.');
    }
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const entitlement = await tx.query<{ analyticsLevel: string }>({
        text: `SELECT p."analyticsLevel"
          FROM "TenantSubscription" s
          JOIN "Plan" p ON p.id = s."planId"
          WHERE s."tenantId" = $1
            AND (
              (s.status IN ('ACTIVE', 'TRIAL') AND s."currentPeriodEnd" > NOW())
              OR (s.status = 'PAST_DUE' AND s."gracePeriodEndsAt" > NOW())
            )
          ORDER BY s."createdAt" DESC LIMIT 1`,
        values: [tenantId],
      });
      const analyticsLevel = entitlement.rows[0]?.analyticsLevel;
      if (!analyticsLevel) {
        throw new ForbiddenException(
          'An active subscription is required to view analytics.',
        );
      }
      const result = await tx.query<{
        slotId: string;
        placement: string;
        impressions: number;
        clicks: number;
      }>({
        text: `SELECT "slotId", placement,
            COUNT(*) FILTER (WHERE "eventType" = 'IMPRESSION')::int AS impressions,
            COUNT(*) FILTER (WHERE "eventType" = 'CLICK')::int AS clicks
          FROM "TenantAdEvent"
          WHERE "tenantId" = $1 AND "createdAt" >= NOW() - ($2 * INTERVAL '1 day')
          GROUP BY "slotId", placement
          ORDER BY impressions DESC, clicks DESC`,
        values: [tenantId, days],
      });
      const slots = result.rows.map((row) => ({
        ...row,
        ctr:
          row.impressions > 0
            ? Number(((row.clicks / row.impressions) * 100).toFixed(2))
            : 0,
      }));
      const impressions = slots.reduce((total, row) => total + row.impressions, 0);
      const clicks = slots.reduce((total, row) => total + row.clicks, 0);
      return {
        days,
        impressions,
        clicks,
        ctr: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0,
        slots: analyticsLevel === 'ADVANCED' ? slots : [],
      };
    });
  }

  private async assertPageBuilderAccess(
    tx: PoolClient,
    tenantId: string,
    targetType: string,
  ): Promise<void> {
    const result = await tx.query<{ pageBuilderLevel: string }>({
      text: `SELECT p."pageBuilderLevel"
        FROM "TenantSubscription" s
        JOIN "Plan" p ON p.id = s."planId"
        WHERE s."tenantId" = $1
          AND (
            (s.status IN ('ACTIVE', 'TRIAL') AND s."currentPeriodEnd" > NOW())
            OR (s.status = 'PAST_DUE' AND s."gracePeriodEndsAt" > NOW())
          )
        ORDER BY s."createdAt" DESC LIMIT 1`,
      values: [tenantId],
    });
    const level = result.rows[0]?.pageBuilderLevel;
    if (!level) {
      throw new ForbiddenException(
        'An active subscription is required to use the page builder.',
      );
    }
    if (level === 'BASIC' && targetType !== 'homepage') {
      throw new ForbiddenException(
        'This page type requires the Advanced page builder plan feature.',
      );
    }
  }

  private assertVisualTarget(
    targetType: string,
    targetId: string,
  ): void {
    const allowedTypes = new Set([
      'homepage',
      'article',
      'category',
      'static',
      'contact',
      'about',
    ]);
    if (!allowedTypes.has(targetType)) {
      throw new NotFoundException('Unsupported visual page target.');
    }
    if (!targetId.trim() || targetId.length > 200) {
      throw new NotFoundException('Invalid visual page target ID.');
    }
  }

  private async getLockedVisualPages(
    tx: PoolClient,
    tenantId: string,
  ): Promise<Record<string, unknown>[]> {
    await tx.query({
      text: `INSERT INTO "TenantWebsiteConfig" ("tenantId")
        VALUES ($1) ON CONFLICT ("tenantId") DO NOTHING`,
      values: [tenantId],
    });
    const result = await tx.query<{ pages: Record<string, unknown>[] }>({
      text: `SELECT pages FROM "TenantWebsiteConfig"
        WHERE "tenantId" = $1 FOR UPDATE`,
      values: [tenantId],
    });
    return result.rows[0]?.pages ?? [];
  }

  async saveVisualDraft(
    tenantId: string,
    actorUserId: string,
    targetType: string,
    targetId: string,
    title: string,
    draftCanvas: Record<string, unknown>,
  ): Promise<{ draftCanvas: Record<string, unknown>; publishedCanvas: Record<string, unknown> | null }> {
    this.assertVisualTarget(targetType, targetId);
    const sanitizedCanvas = validateAndSanitizeCanvas(
      draftCanvas as unknown as PageBuilderCanvasConfig,
    ) as unknown as Record<string, unknown>;
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      await this.assertPageBuilderAccess(tx, tenantId, targetType);
      const pages = await this.getLockedVisualPages(tx, tenantId);
      const index = pages.findIndex(
        (page) =>
          page.targetType === targetType &&
          page.targetId === targetId,
      );
      const page =
        index >= 0
          ? (pages[index] as Record<string, unknown>)
          : {
              id: `${targetType}-${targetId}`,
              targetType,
              targetId,
              title,
              status: 'DRAFT',
              draftCanvas: sanitizedCanvas,
              publishedCanvas: null,
            };
      const nextPage = {
        ...page,
        title,
        targetType,
        targetId,
        draftCanvas: sanitizedCanvas,
        publishedCanvas:
          typeof page.publishedCanvas === 'object'
            ? (page.publishedCanvas as Record<string, unknown>)
            : null,
      } as Record<string, unknown>;
      const nextPages =
        index >= 0
          ? pages.map((item, itemIndex) =>
              itemIndex === index ? nextPage : item,
            )
          : [...pages, nextPage];
      await tx.query({
        text: `INSERT INTO "TenantWebsiteConfig"
          ("tenantId", pages, "updatedBy", "updatedAt")
          VALUES ($1, $2::jsonb, $3, NOW())
          ON CONFLICT ("tenantId") DO UPDATE
            SET pages = EXCLUDED.pages,
                "updatedBy" = EXCLUDED."updatedBy",
                "updatedAt" = NOW()`,
        values: [tenantId, JSON.stringify(nextPages), actorUserId],
      });
      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'TENANT_VISUAL_PAGE_DRAFT_SAVED',
          targetType: 'VisualPage',
          targetId: `${targetType}:${targetId}`,
          metadata: { targetType, targetId, title },
        },
        tx,
      );
      return {
        draftCanvas: sanitizedCanvas,
        publishedCanvas:
          typeof nextPage.publishedCanvas === 'object'
            ? (nextPage.publishedCanvas as Record<string, unknown>)
            : null,
      };
    });
  }

  async publishVisualDraft(
    tenantId: string,
    actorUserId: string,
    targetType: string,
    targetId: string,
    title: string,
    draftCanvas: Record<string, unknown>,
  ): Promise<{ draftCanvas: Record<string, unknown>; publishedCanvas: Record<string, unknown> }> {
    this.assertVisualTarget(targetType, targetId);
    const sanitizedCanvas = validateAndSanitizeCanvas(
      draftCanvas as unknown as PageBuilderCanvasConfig,
    ) as unknown as Record<string, unknown>;
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      await this.assertPageBuilderAccess(tx, tenantId, targetType);
      const pages = await this.getLockedVisualPages(tx, tenantId);
      const index = pages.findIndex(
        (page) =>
          page.targetType === targetType && page.targetId === targetId,
      );
      const currentPage = pages[index];
      const nextPage = {
        ...(currentPage ?? {
          id: `${targetType}-${targetId}`,
          targetType,
          targetId,
        }),
        title,
        status: 'PUBLISHED',
        draftCanvas: sanitizedCanvas,
        publishedCanvas: sanitizedCanvas,
      };
      const nextPages =
        index >= 0
          ? pages.map((page, pageIndex) =>
              pageIndex === index ? nextPage : page,
            )
          : [...pages, nextPage];
      await tx.query({
        text: `INSERT INTO "TenantWebsiteConfig"
          ("tenantId", pages, "updatedBy", "updatedAt")
          VALUES ($1, $2::jsonb, $3, NOW())
          ON CONFLICT ("tenantId") DO UPDATE
            SET pages = EXCLUDED.pages,
                "updatedBy" = EXCLUDED."updatedBy",
                "updatedAt" = NOW()`,
        values: [tenantId, JSON.stringify(nextPages), actorUserId],
      });
      await tx.query({
        text: `INSERT INTO "TenantWebsitePageRevision"
          ("tenantId", "targetType", "targetId", title,
           "draftCanvas", "publishedCanvas", "publishedBy", "publishedAt")
          VALUES ($1, $2, $3, $4, $5::jsonb, $5::jsonb, $6, NOW())`,
        values: [
          tenantId,
          targetType,
          targetId,
          title,
          JSON.stringify(sanitizedCanvas),
          actorUserId,
        ],
      });
      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'TENANT_VISUAL_PAGE_PUBLISHED',
          targetType: 'VisualPage',
          targetId: `${targetType}:${targetId}`,
          metadata: { targetType, targetId, title },
        },
        tx,
      );
      return {
        draftCanvas: sanitizedCanvas,
        publishedCanvas: sanitizedCanvas,
      };
    });
  }

  async listVisualRevisions(
    tenantId: string,
    targetType: string,
    targetId: string,
  ) {
    this.assertVisualTarget(targetType, targetId);
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      await this.assertPageBuilderAccess(tx, tenantId, targetType);
      const result = await tx.query({
        text: `SELECT "id", "targetType", "targetId", title,
          "publishedCanvas", "publishedAt"
          FROM "TenantWebsitePageRevision"
          WHERE "tenantId" = $1
            AND "targetType" = $2
            AND "targetId" = $3
          ORDER BY "publishedAt" DESC
          LIMIT 50`,
        values: [tenantId, targetType, targetId],
      });
      return result.rows;
    });
  }

  async restoreVisualRevision(
    tenantId: string,
    actorUserId: string,
    revisionId: string,
  ) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query<{
        targetType: string;
        targetId: string;
        title: string;
        publishedCanvas: Record<string, unknown>;
      }>({
        text: `SELECT "targetType", "targetId", title, "publishedCanvas"
          FROM "TenantWebsitePageRevision"
          WHERE "tenantId" = $1 AND "id" = $2`,
        values: [tenantId, revisionId],
      });
      const revision = result.rows[0];
      if (!revision) {
        throw new NotFoundException('Visual page revision not found.');
      }
      this.assertVisualTarget(revision.targetType, revision.targetId);
      await this.assertPageBuilderAccess(
        tx,
        tenantId,
        revision.targetType,
      );
      const sanitizedCanvas = validateAndSanitizeCanvas(
        revision.publishedCanvas as unknown as PageBuilderCanvasConfig,
      ) as unknown as Record<string, unknown>;
      const pages = await this.getLockedVisualPages(tx, tenantId);
      const index = pages.findIndex(
        (page) =>
          page.targetType === revision.targetType &&
          page.targetId === revision.targetId,
      );
      const nextPage = {
        ...(pages[index] ?? {
          id: `${revision.targetType}-${revision.targetId}`,
          targetType: revision.targetType,
          targetId: revision.targetId,
        }),
        title: revision.title,
        status: 'PUBLISHED',
        draftCanvas: sanitizedCanvas,
        publishedCanvas: sanitizedCanvas,
      };
      const nextPages =
        index >= 0
          ? pages.map((page, pageIndex) =>
              pageIndex === index ? nextPage : page,
            )
          : [...pages, nextPage];
      await tx.query({
        text: `INSERT INTO "TenantWebsiteConfig"
          ("tenantId", pages, "updatedBy", "updatedAt")
          VALUES ($1, $2::jsonb, $3, NOW())
          ON CONFLICT ("tenantId") DO UPDATE
            SET pages = EXCLUDED.pages,
                "updatedBy" = EXCLUDED."updatedBy",
                "updatedAt" = NOW()`,
        values: [tenantId, JSON.stringify(nextPages), actorUserId],
      });
      await tx.query({
        text: `INSERT INTO "TenantWebsitePageRevision"
          ("tenantId", "targetType", "targetId", title,
           "draftCanvas", "publishedCanvas", "publishedBy", "publishedAt")
          VALUES ($1, $2, $3, $4, $5::jsonb, $5::jsonb, $6, NOW())`,
        values: [
          tenantId,
          revision.targetType,
          revision.targetId,
          revision.title,
          JSON.stringify(sanitizedCanvas),
          actorUserId,
        ],
      });
      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'TENANT_VISUAL_PAGE_RESTORED',
          targetType: 'TenantWebsitePageRevision',
          targetId: revisionId,
          metadata: {
            targetType: revision.targetType,
            targetId: revision.targetId,
          },
        },
        tx,
      );
      return {
        targetType: revision.targetType,
        targetId: revision.targetId,
        title: revision.title,
        draftCanvas: sanitizedCanvas,
        publishedCanvas: sanitizedCanvas,
      };
    });
  }
}
