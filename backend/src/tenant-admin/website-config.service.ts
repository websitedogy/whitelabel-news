import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { AuditService } from '../auth/audit.service.js';
import type { UpdateWebsiteConfigDto } from './website-config.dto.js';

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
    const existing = await this.getConfig(tenantId);
    const next = {
      seo: dto.seo ?? existing.seo,
      menus: dto.menus ?? existing.menus,
      pages: dto.pages ?? existing.pages,
      ads: dto.ads ?? existing.ads,
      addons: dto.addons ?? existing.addons,
    };

    return this.database.withTenantTransaction(tenantId, async (tx) => {
      const result = await tx.query<{
        seo: Record<string, unknown>;
        menus: Record<string, unknown>[];
        pages: Record<string, unknown>[];
        ads: Record<string, unknown>[];
        addons: Record<string, unknown>[];
        updatedAt: Date;
      }>({
        text: `INSERT INTO "TenantWebsiteConfig"
          ("tenantId", seo, menus, pages, ads, addons, "updatedBy", "updatedAt")
          VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7, NOW())
          ON CONFLICT ("tenantId") DO UPDATE
            SET seo = EXCLUDED.seo,
                menus = EXCLUDED.menus,
                pages = EXCLUDED.pages,
                ads = EXCLUDED.ads,
                addons = EXCLUDED.addons,
                "updatedBy" = EXCLUDED."updatedBy",
                "updatedAt" = NOW()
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
}
