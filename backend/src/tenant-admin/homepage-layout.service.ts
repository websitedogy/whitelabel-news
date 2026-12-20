import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditService } from '../auth/audit.service.js';
import { DatabaseService } from '../database/database.service.js';
import {
  DEFAULT_HOMEPAGE_LAYOUT,
  type HomepageLayoutConfig,
  type HomepageLocale,
  type HomepageThemeId,
  type HomepageWidgetConfig,
  type PageBuilderCanvasConfig,
} from '../homepage-layout/homepage-layout.config.js';
import type { UpdateHomepageLayoutDto } from './homepage-layout.dto.js';
import { sanitizeTenantCss } from './tenant-css-sanitizer.js';
import { sanitizeWidgetSettings } from './widget-settings-sanitizer.js';
import { validateAndSanitizeCanvas } from './canvas-validation.js';

export interface StoredHomepageLayout extends HomepageLayoutConfig {
  updatedAt: Date | null;
}

function sanitizePageBuilderCanvas(
  canvas: PageBuilderCanvasConfig,
): PageBuilderCanvasConfig {
  return validateAndSanitizeCanvas(canvas);
}

@Injectable()
export class HomepageLayoutService {
  constructor(
    private readonly database: DatabaseService,
    private readonly auditService: AuditService,
  ) {}

  async getLayout(tenantId: string): Promise<StoredHomepageLayout> {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query<{
        themeId: HomepageThemeId;
        locale: HomepageLocale;
        widgets: HomepageWidgetConfig[];
        breakingStories: string[];
        canvasLayout: PageBuilderCanvasConfig;
        publishedCanvasLayout: PageBuilderCanvasConfig;
        updatedAt: Date;
      }>({
        text: `SELECT "themeId", locale, widgets, "breakingStories",
          "canvasLayout", "publishedCanvasLayout", "updatedAt"
          FROM "TenantHomepageConfig" WHERE "tenantId" = $1`,
        values: [tenantId],
      });
      const stored = result.rows[0];
      const planResult = await tx.query<{ allowedThemeIds: HomepageThemeId[] }>({
        text: `SELECT p."allowedThemeIds"
          FROM "TenantSubscription" s
          JOIN "Plan" p ON p.id = s."planId"
          WHERE s."tenantId" = $1
            AND s.status IN ('ACTIVE', 'TRIAL')
          ORDER BY s."createdAt" DESC
          LIMIT 1`,
        values: [tenantId],
      });
      const availableThemeIds =
        planResult.rows[0]?.allowedThemeIds ?? ['modern'];
      return stored
        ? {
            themeId: stored.themeId,
            locale: stored.locale,
            widgets: stored.widgets,
            breakingStories: stored.breakingStories ?? [],
            canvas: stored.canvasLayout ?? { rows: [], customCss: '' },
            publishedCanvas:
              stored.publishedCanvasLayout ?? { rows: [], customCss: '' },
            availableThemeIds,
            updatedAt: stored.updatedAt,
          }
        : {
            ...DEFAULT_HOMEPAGE_LAYOUT,
            availableThemeIds,
            widgets: DEFAULT_HOMEPAGE_LAYOUT.widgets.map((widget) => ({
              ...widget,
            })),
            updatedAt: null,
          };
    });
  }

  async updateLayout(
    tenantId: string,
    actorUserId: string,
    dto: UpdateHomepageLayoutDto,
  ): Promise<StoredHomepageLayout> {
    return this.saveDraft(tenantId, actorUserId, dto);
  }

  async saveDraft(
    tenantId: string,
    actorUserId: string,
    dto: UpdateHomepageLayoutDto,
  ): Promise<StoredHomepageLayout> {
    let allowedThemeIds = ['modern', 'classic', 'magazine'];
    if (typeof this.database.query === 'function') {
      const planResult = await this.database.query<{ allowedThemeIds: string[] }>({
        text: `SELECT p."allowedThemeIds"
          FROM "TenantSubscription" s
          JOIN "Plan" p ON p.id = s."planId"
          WHERE s."tenantId" = $1
            AND s.status IN ('ACTIVE', 'TRIAL')
          ORDER BY s."createdAt" DESC
          LIMIT 1`,
        values: [tenantId],
      });
      allowedThemeIds =
        planResult.rows[0]?.allowedThemeIds ?? allowedThemeIds;
    }
    if (!allowedThemeIds.includes(dto.themeId)) {
      throw new BadRequestException(
        `Theme "${dto.themeId}" is not available for the tenant's current plan.`,
      );
    }

    const enabledContentWidgets = dto.widgets.filter(
      (widget) => widget.enabled && widget.type !== 'newsroom-note',
    );
    if (enabledContentWidgets.length === 0) {
      throw new BadRequestException(
        'Enable at least one story widget before saving the homepage.',
      );
    }

    const draftCanvas = dto.canvas ?? { rows: [], customCss: '' };
    const sanitizedDraftCanvas = sanitizePageBuilderCanvas(draftCanvas);

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const existing = await tx.query<{
        publishedCanvasLayout: PageBuilderCanvasConfig;
      }>({
        text: `SELECT "publishedCanvasLayout"
          FROM "TenantHomepageConfig" WHERE "tenantId" = $1`,
        values: [tenantId],
      });
      const publishedCanvas =
        existing.rows[0]?.publishedCanvasLayout ??
        dto.publishedCanvas ??
        { rows: [], customCss: '' };
      const sanitizedPublishedCanvas =
        sanitizePageBuilderCanvas(publishedCanvas);

      const result = await tx.query<{
        themeId: HomepageThemeId;
        locale: HomepageLocale;
        widgets: HomepageWidgetConfig[];
        breakingStories: string[];
        canvasLayout: PageBuilderCanvasConfig;
        publishedCanvasLayout: PageBuilderCanvasConfig;
        updatedAt: Date;
      }>({
        text: `INSERT INTO "TenantHomepageConfig"
            ("tenantId", "themeId", locale, widgets, "breakingStories",
             "canvasLayout", "publishedCanvasLayout", "updatedBy", "updatedAt")
          VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8, NOW())
          ON CONFLICT ("tenantId") DO UPDATE
            SET "themeId" = EXCLUDED."themeId",
                locale = EXCLUDED.locale,
                widgets = EXCLUDED.widgets,
                "breakingStories" = EXCLUDED."breakingStories",
                "canvasLayout" = EXCLUDED."canvasLayout",
                "publishedCanvasLayout" = EXCLUDED."publishedCanvasLayout",
                "updatedBy" = EXCLUDED."updatedBy",
                "updatedAt" = NOW()
          RETURNING "themeId", locale, widgets, "breakingStories",
            "canvasLayout", "publishedCanvasLayout", "updatedAt"`,
        values: [
          tenantId,
          dto.themeId,
          dto.locale,
          JSON.stringify(dto.widgets),
          JSON.stringify(dto.breakingStories),
          JSON.stringify(sanitizedDraftCanvas),
          JSON.stringify(sanitizedPublishedCanvas),
          actorUserId,
        ],
      });

      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'TENANT_HOMEPAGE_LAYOUT_UPDATED',
          targetType: 'TenantHomepageConfig',
          targetId: tenantId,
          metadata: {
            themeId: dto.themeId,
            locale: dto.locale,
            breakingStoryCount: dto.breakingStories.length,
            enabledWidgets: dto.widgets
              .filter((widget) => widget.enabled)
              .map((widget) => widget.type),
          },
        },
        tx,
      );

      const stored = result.rows[0];
      if (!stored) {
        throw new Error('Homepage layout save returned no row.');
      }
      return {
        themeId: stored.themeId,
        locale: stored.locale,
        widgets: stored.widgets,
        breakingStories: stored.breakingStories ?? [],
        canvas: stored.canvasLayout ?? sanitizedDraftCanvas,
        publishedCanvas:
          stored.publishedCanvasLayout ?? sanitizedPublishedCanvas,
        updatedAt: stored.updatedAt,
      };
    });
  }

  async publishLayout(
    tenantId: string,
    actorUserId: string,
    dto: UpdateHomepageLayoutDto,
  ): Promise<StoredHomepageLayout> {
    const savedDraft = await this.saveDraft(tenantId, actorUserId, dto);
    const draftCanvas =
      savedDraft.canvas ?? dto.canvas ?? { rows: [], customCss: '' };
    const sanitizedDraftCanvas = sanitizePageBuilderCanvas(draftCanvas);

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query<{
        themeId: HomepageThemeId;
        locale: HomepageLocale;
        widgets: HomepageWidgetConfig[];
        breakingStories: string[];
        canvasLayout: PageBuilderCanvasConfig;
        publishedCanvasLayout: PageBuilderCanvasConfig;
        updatedAt: Date;
      }>({
        text: `UPDATE "TenantHomepageConfig"
          SET "themeId" = $2,
              locale = $3,
              widgets = $4::jsonb,
              "breakingStories" = $5::jsonb,
              "canvasLayout" = $6::jsonb,
              "publishedCanvasLayout" = $6::jsonb,
              "updatedBy" = $7,
              "updatedAt" = NOW()
          WHERE "tenantId" = $1
          RETURNING "themeId", locale, widgets, "breakingStories",
            "canvasLayout", "publishedCanvasLayout", "updatedAt"`,
        values: [
          tenantId,
          dto.themeId,
          dto.locale,
          JSON.stringify(dto.widgets),
          JSON.stringify(dto.breakingStories),
          JSON.stringify(sanitizedDraftCanvas),
          actorUserId,
        ],
      });

      const stored = result.rows[0];
      if (!stored) {
        throw new BadRequestException('Homepage layout has not been initialized.');
      }

      await tx.query({
        text: `INSERT INTO "TenantHomepagePublishRevision"
          ("tenantId", "themeId", locale, widgets, "breakingStories",
           "canvasLayout", "publishedCanvasLayout", "publishedBy", "publishedAt")
          VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $6::jsonb, $7, NOW())`,
        values: [
          tenantId,
          dto.themeId,
          dto.locale,
          JSON.stringify(dto.widgets),
          JSON.stringify(dto.breakingStories),
          JSON.stringify(draftCanvas),
          actorUserId,
        ],
      });

      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'TENANT_HOMEPAGE_LAYOUT_PUBLISHED',
          targetType: 'TenantHomepageConfig',
          targetId: tenantId,
          metadata: {
            themeId: dto.themeId,
            locale: dto.locale,
            breakingStoryCount: dto.breakingStories.length,
          },
        },
        tx,
      );

      return {
        themeId: stored.themeId,
        locale: stored.locale,
        widgets: stored.widgets,
        breakingStories: stored.breakingStories ?? [],
        canvas: stored.canvasLayout,
        publishedCanvas: stored.publishedCanvasLayout,
        updatedAt: stored.updatedAt,
      };
    });
  }

  async listPublishRevisions(tenantId: string) {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query({
        text: `SELECT "id", "themeId", locale, widgets, "breakingStories",
          "publishedCanvasLayout", "publishedAt"
          FROM "TenantHomepagePublishRevision"
          WHERE "tenantId" = $1
          ORDER BY "publishedAt" DESC
          LIMIT 25`,
        values: [tenantId],
      });
      return result.rows;
    });
  }

  async restorePublishedRevision(
    tenantId: string,
    actorUserId: string,
    revisionId: string,
  ): Promise<StoredHomepageLayout> {
    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query<{
        id: string;
        themeId: HomepageThemeId;
        locale: HomepageLocale;
        widgets: HomepageWidgetConfig[];
        breakingStories: string[];
        publishedCanvasLayout: PageBuilderCanvasConfig;
      }>({
        text: `SELECT "id", "themeId", locale, widgets, "breakingStories",
          "publishedCanvasLayout"
          FROM "TenantHomepagePublishRevision"
          WHERE "tenantId" = $1 AND "id" = $2`,
        values: [tenantId, revisionId],
      });
      const revision = result.rows[0];
      if (!revision) {
        throw new BadRequestException('Published homepage revision not found.');
      }

      const canvas = sanitizePageBuilderCanvas(revision.publishedCanvasLayout);
      const updated = await tx.query<{
        themeId: HomepageThemeId;
        locale: HomepageLocale;
        widgets: HomepageWidgetConfig[];
        breakingStories: string[];
        canvasLayout: PageBuilderCanvasConfig;
        publishedCanvasLayout: PageBuilderCanvasConfig;
        updatedAt: Date;
      }>({
        text: `UPDATE "TenantHomepageConfig"
          SET "themeId" = $2,
              locale = $3,
              widgets = $4::jsonb,
              "breakingStories" = $5::jsonb,
              "canvasLayout" = $6::jsonb,
              "publishedCanvasLayout" = $6::jsonb,
              "updatedBy" = $7,
              "updatedAt" = NOW()
          WHERE "tenantId" = $1
          RETURNING "themeId", locale, widgets, "breakingStories",
            "canvasLayout", "publishedCanvasLayout", "updatedAt"`,
        values: [
          tenantId,
          revision.themeId,
          revision.locale,
          JSON.stringify(revision.widgets),
          JSON.stringify(revision.breakingStories ?? []),
          JSON.stringify(canvas),
          actorUserId,
        ],
      });
      const stored = updated.rows[0];
      if (!stored) {
        throw new BadRequestException('Homepage layout has not been initialized.');
      }

      await this.auditService.recordTenantEvent(
        tenantId,
        {
          actorUserId,
          action: 'TENANT_HOMEPAGE_LAYOUT_RESTORED',
          targetType: 'TenantHomepagePublishRevision',
          targetId: revisionId,
          metadata: { revisionId },
        },
        tx,
      );

      return {
        themeId: stored.themeId,
        locale: stored.locale,
        widgets: stored.widgets,
        breakingStories: stored.breakingStories ?? [],
        canvas: stored.canvasLayout,
        publishedCanvas: stored.publishedCanvasLayout,
        updatedAt: stored.updatedAt,
      };
    });
  }
}
