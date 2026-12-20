import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import type { UpdatePlatformSettingsDto } from './platform-settings.dto.js';

@Injectable()
export class PlatformSettingsService {
  constructor(
    private readonly database: DatabaseService,
  ) {}

  async getSettings(actorUserId: string) {
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      await tx.query({
        text: `INSERT INTO "PlatformSetting" (id) VALUES ('default')
          ON CONFLICT (id) DO NOTHING`,
      });
      const result = await tx.query({
        text: `SELECT * FROM "PlatformSetting" WHERE id = 'default'`,
      });
      return result.rows[0];
    });
  }

  async updateSettings(actorUserId: string, dto: UpdatePlatformSettingsDto) {
    return this.database.withPlatformAdminTransaction(actorUserId, async (tx) => {
      await tx.query({
        text: `INSERT INTO "PlatformSetting" (id) VALUES ('default')
          ON CONFLICT (id) DO NOTHING`,
      });

      const existingResult = await tx.query({
        text: `SELECT * FROM "PlatformSetting" WHERE id = 'default' FOR UPDATE`,
      });
      const existing = existingResult.rows[0];
      const updatedResult = await tx.query({
        text: `UPDATE "PlatformSetting" SET
          "platformName" = $1,
          "platformLogoUrl" = $2,
          "supportEmail" = $3,
          "defaultTimezone" = $4,
          "defaultLanguage" = $5,
          "maintenanceMode" = $6,
          "registrationPolicy" = $7,
          "defaultPlanId" = $8,
          "defaultTrialDays" = $9,
          "emailNotificationsEnabled" = $10,
          "updatedByUserId" = $11,
          "updatedAt" = NOW()
          WHERE id = 'default' RETURNING *`,
        values: [
          dto.platformName?.trim() ?? existing.platformName,
          dto.platformLogoUrl !== undefined
            ? dto.platformLogoUrl?.trim() || null
            : existing.platformLogoUrl,
          dto.supportEmail?.trim().toLowerCase() ?? existing.supportEmail,
          dto.defaultTimezone?.trim() ?? existing.defaultTimezone,
          dto.defaultLanguage?.trim() ?? existing.defaultLanguage,
          dto.maintenanceMode ?? existing.maintenanceMode,
          dto.registrationPolicy ?? existing.registrationPolicy,
          dto.defaultPlanId !== undefined
            ? dto.defaultPlanId || null
            : existing.defaultPlanId,
          dto.defaultTrialDays ?? existing.defaultTrialDays,
          dto.emailNotificationsEnabled ?? existing.emailNotificationsEnabled,
          actorUserId,
        ],
      });
      const updated = updatedResult.rows[0];

      await tx.query({
        text: `INSERT INTO "AuditLog"
          (id, "actorUserId", action, "targetType", "targetId", metadata)
          VALUES ($1, $2, 'PLATFORM_SETTINGS_UPDATED', 'PlatformSetting',
            'default', $3::jsonb)`,
        values: [
          randomUUID(),
          actorUserId,
          JSON.stringify({
            maintenanceMode: updated.maintenanceMode,
            registrationPolicy: updated.registrationPolicy,
            defaultPlanId: updated.defaultPlanId,
          }),
        ],
      });

      return updated;
    });
  }
}
