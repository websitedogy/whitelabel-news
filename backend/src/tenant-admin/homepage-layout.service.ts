import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditService } from '../auth/audit.service.js';
import { DatabaseService } from '../database/database.service.js';
import {
  DEFAULT_HOMEPAGE_LAYOUT,
  type HomepageLayoutConfig,
  type HomepageLocale,
  type HomepageThemeId,
  type HomepageWidgetConfig,
} from '../homepage-layout/homepage-layout.config.js';
import type { UpdateHomepageLayoutDto } from './homepage-layout.dto.js';

export interface StoredHomepageLayout extends HomepageLayoutConfig {
  updatedAt: Date | null;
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
        updatedAt: Date;
      }>({
        text: `SELECT "themeId", locale, widgets, "breakingStories", "updatedAt"
          FROM "TenantHomepageConfig" WHERE "tenantId" = $1`,
        values: [tenantId],
      });
      const stored = result.rows[0];
      return stored
        ? { ...stored }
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

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query<{
        themeId: HomepageThemeId;
        locale: HomepageLocale;
        widgets: HomepageWidgetConfig[];
        breakingStories: string[];
        updatedAt: Date;
      }>({
        text: `INSERT INTO "TenantHomepageConfig"
            ("tenantId", "themeId", locale, widgets, "breakingStories", "updatedBy", "updatedAt")
          VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, NOW())
          ON CONFLICT ("tenantId") DO UPDATE
            SET "themeId" = EXCLUDED."themeId",
                locale = EXCLUDED.locale,
                widgets = EXCLUDED.widgets,
                "breakingStories" = EXCLUDED."breakingStories",
                "updatedBy" = EXCLUDED."updatedBy",
                "updatedAt" = NOW()
          RETURNING "themeId", locale, widgets, "breakingStories", "updatedAt"`,
        values: [
          tenantId,
          dto.themeId,
          dto.locale,
          JSON.stringify(dto.widgets),
          JSON.stringify(dto.breakingStories),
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
      return stored;
    });
  }
}
