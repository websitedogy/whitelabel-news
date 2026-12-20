import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { AuditService } from '../auth/audit.service.js';
import type { PoolClient } from 'pg';
import type { UpdateWebsiteConfigDto } from './website-config.dto.js';
import { validateAndSanitizeCanvas } from './canvas-validation.js';
import type { PageBuilderCanvasConfig } from '../homepage-layout/homepage-layout.config.js';

export interface TenantWebsiteConfig {
  seo: Record<string, unknown>;
  menus: Record<string, unknown>[];
  pages: Record<string, unknown>[];
  ads: Record<string, unknown>[];
  addons: Record<string, unknown>[];
  updatedAt: Date | null;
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
      return stored ?? {
        seo: {},
        menus: [],
        pages: [],
        ads: [],
        addons: [],
        updatedAt: null,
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
      const visualPages = existing.pages.filter(
        (page) =>
          typeof page.targetType === 'string' &&
          typeof page.targetId === 'string' &&
          (page.draftCanvas !== undefined ||
            page.publishedCanvas !== undefined),
      );
      const next = {
        seo: dto.seo ?? existing.seo,
        menus: dto.menus ?? existing.menus,
        pages:
          dto.pages === undefined
            ? existing.pages
            : [...dto.pages, ...visualPages],
        ads: dto.ads ?? existing.ads,
        addons: dto.addons ?? existing.addons,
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
      return stored;
    });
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
