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

export interface StoredHomepageLayout extends HomepageLayoutConfig {
  updatedAt: Date | null;
}

function sanitizeTenantCss(css: string | undefined): string {
  if (!css) return '';
  const normalized = css.toLowerCase();
  if (
    normalized.includes('@import') ||
    normalized.includes('expression(') ||
    normalized.includes('javascript:') ||
    normalized.includes('</style') ||
    normalized.includes('url(')
  ) {
    throw new BadRequestException(
      'Custom CSS cannot import external resources or contain executable expressions.',
    );
  }
  return css.slice(0, 10000);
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
      return stored
        ? {
            themeId: stored.themeId,
            locale: stored.locale,
            widgets: stored.widgets,
            breakingStories: stored.breakingStories ?? [],
            canvas: stored.canvasLayout ?? { rows: [], customCss: '' },
            publishedCanvas:
              stored.publishedCanvasLayout ?? { rows: [], customCss: '' },
            updatedAt: stored.updatedAt,
          }
        : {
            ...DEFAULT_HOMEPAGE_LAYOUT,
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
    const enabledContentWidgets = dto.widgets.filter(
      (widget) => widget.enabled && widget.type !== 'newsroom-note',
    );
    if (enabledContentWidgets.length === 0) {
      throw new BadRequestException(
        'Enable at least one story widget before saving the homepage.',
      );
    }

    const draftCanvas = dto.canvas ?? dto.publishedCanvas ?? { rows: [], customCss: '' };
    const publishedCanvas =
      dto.publishedCanvas ?? dto.canvas ?? { rows: [], customCss: '' };
    draftCanvas.customCss = sanitizeTenantCss(draftCanvas.customCss);
    publishedCanvas.customCss = sanitizeTenantCss(publishedCanvas.customCss);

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
          JSON.stringify(draftCanvas),
          JSON.stringify(publishedCanvas),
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
        canvas: stored.canvasLayout ?? draftCanvas,
        publishedCanvas: stored.publishedCanvasLayout ?? publishedCanvas,
        updatedAt: stored.updatedAt,
      };
    });
  }
}
