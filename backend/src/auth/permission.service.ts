import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { TenantRole } from '../database/enums.js';
import { RedisService } from '../redis/redis.service.js';
import {
  ALLOWED_TENANT_PERMISSION_KEYS,
  normalizeAndValidatePermissionKeys,
  SYSTEM_ROLE_TEMPLATES,
  TENANT_PERMISSION_CATALOG,
} from './permission-catalog.js';
import {
  executeAuthSql,
  queryAuthSql,
  type AuthSqlTransaction,
} from './sql-executor.js';

const PERMISSION_CACHE_NAMESPACE = 'perms';
const PERMISSION_CACHE_TTL_SECONDS = 60;

@Injectable()
export class PermissionService implements OnModuleInit {
  private readonly logger = new Logger(PermissionService.name);
  private catalogSeeded = false;

  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.SKIP_DB_CONNECT === 'true') {
      return;
    }
    try {
      await this.ensureCatalogSeeded();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      this.logger.warn(`Deferred permission catalog seed: ${msg}`);
    }
  }

  async ensureCatalogSeeded(): Promise<void> {
    if (this.catalogSeeded) {
      return;
    }

    for (const entry of TENANT_PERMISSION_CATALOG) {
      await this.database.query({
        text: `INSERT INTO "Permission"
            (id, key, module, label, description, "isTenantScoped", "createdAt")
          VALUES ($1, $2, $3, $4, $5, TRUE, NOW())
          ON CONFLICT (key) DO UPDATE SET
            module = EXCLUDED.module,
            label = EXCLUDED.label,
            description = EXCLUDED.description`,
        values: [
          randomUUID(),
          entry.key,
          entry.module,
          entry.label,
          entry.description,
        ],
      });
    }

    this.catalogSeeded = true;
  }

  async ensureTenantDefaultTemplates(
    tenantId: string,
    tx?: AuthSqlTransaction,
  ): Promise<void> {
    await this.ensureCatalogSeeded();
    const run = async (client: AuthSqlTransaction) => {
      const permissions = await queryAuthSql<{
        id: string;
        key: string;
      }>(
        client,
        `SELECT id, key FROM "Permission" WHERE "isTenantScoped" = TRUE`,
      );
      const idByKey = new Map(permissions.map((permission) => [permission.key, permission.id]));

      for (const definition of SYSTEM_ROLE_TEMPLATES) {
        const templateRows = await queryAuthSql<{ id: string }>(
          client,
          `INSERT INTO "RoleTemplate"
              (id, "tenantId", name, slug, description, "isSystem", "createdAt", "updatedAt")
            VALUES ($1, $2, $3, $4, $5, TRUE, NOW(), NOW())
            ON CONFLICT ("tenantId", slug) DO UPDATE SET
              name = EXCLUDED.name,
              description = EXCLUDED.description,
              "isSystem" = TRUE,
              "updatedAt" = NOW()
            RETURNING id`,
          [
            randomUUID(),
            tenantId,
            definition.name,
            definition.slug,
            definition.description,
          ],
        );
        const template = templateRows[0];
        const existingLinks = await queryAuthSql<{ count: string }>(
          client,
          `SELECT COUNT(*)::text AS count FROM "RoleTemplatePermission"
            WHERE "tenantId" = $1 AND "templateId" = $2`,
          [tenantId, template.id],
        );
        if (Number(existingLinks[0]?.count ?? 0) === 0) {
          for (const key of definition.permissions) {
            const permissionId = idByKey.get(key);
            if (!permissionId) {
              continue;
            }
            await executeAuthSql(
              client,
              `INSERT INTO "RoleTemplatePermission"
                  (id, "tenantId", "templateId", "permissionId", "createdAt")
                VALUES ($1, $2, $3, $4, NOW())
                ON CONFLICT ("templateId", "permissionId") DO NOTHING`,
              [randomUUID(), tenantId, template.id, permissionId],
            );
          }
        }
      }
    };

    if (tx) {
      const currentRows = await queryAuthSql<{ tenantId: string | null }>(
        tx,
        `SELECT NULLIF(current_setting('app.current_tenant_id', true), '') AS "tenantId"`,
      );
      const previousTenantId = currentRows[0]?.tenantId ?? null;
      if (previousTenantId !== tenantId) {
        await executeAuthSql(
          tx,
          `SELECT set_config('app.current_tenant_id', $1, true)`,
          [tenantId],
        );
      }
      await run(tx);
      if (previousTenantId !== tenantId) {
        await executeAuthSql(
          tx,
          `SELECT set_config('app.current_tenant_id', $1, true)`,
          [previousTenantId ?? ''],
        );
      }
      return;
    }

    await this.database.withTenantTransaction(tenantId, run);
  }

  validateRequestedPermissions(keys: readonly string[]): string[] {
    const { valid, invalid } = normalizeAndValidatePermissionKeys(keys);
    if (invalid.length > 0) {
      throw new BadRequestException(
        `Invalid or disallowed permissions: ${invalid.join(', ')}`,
      );
    }
    return valid;
  }

  async resolveTemplatePermissions(
    tenantId: string,
    templateId: string | undefined,
    explicitPermissions?: readonly string[],
    tx?: AuthSqlTransaction,
  ): Promise<{ resolvedTemplateId: string | null; permissionKeys: string[] }> {
    const runner = async (client: AuthSqlTransaction) => {
      await this.ensureTenantDefaultTemplates(tenantId, client);

      let resolvedTemplateId: string | null = null;
      let templatePermissionKeys: string[] = [];

      if (templateId) {
        const rows = await queryAuthSql<{
          id: string;
          key: string;
        }>(
          client,
          `SELECT rt.id, p.key
            FROM "RoleTemplate" rt
            LEFT JOIN "RoleTemplatePermission" rtp
              ON rtp."templateId" = rt.id AND rtp."tenantId" = rt."tenantId"
            LEFT JOIN "Permission" p ON p.id = rtp."permissionId"
            WHERE rt.id = $1 AND rt."tenantId" = $2`,
          [templateId, tenantId],
        );
        if (rows.length === 0) {
          throw new BadRequestException(
            'Selected role template does not belong to this tenant.',
          );
        }
        resolvedTemplateId = rows[0].id;
        templatePermissionKeys = rows
          .map((row) => row.key)
          .filter(
            (key): key is string =>
              Boolean(key) && ALLOWED_TENANT_PERMISSION_KEYS.has(key),
          );
      }

      if (explicitPermissions !== undefined) {
        return {
          resolvedTemplateId,
          permissionKeys: this.validateRequestedPermissions(explicitPermissions),
        };
      }

      return {
        resolvedTemplateId,
        permissionKeys: templatePermissionKeys,
      };
    };

    if (tx) {
      return runner(tx);
    }
    return this.database.withTenantTransaction(tenantId, runner);
  }

  async replaceMembershipPermissions(
    tenantId: string,
    membershipId: string,
    permissionKeys: readonly string[],
    grantedByUserId: string,
    tx?: AuthSqlTransaction,
  ): Promise<string[]> {
    await this.ensureCatalogSeeded();
    const validKeys = this.validateRequestedPermissions(permissionKeys);

    const run = async (client: AuthSqlTransaction) => {
      await executeAuthSql(
        client,
        `DELETE FROM "MembershipPermission"
          WHERE "tenantId" = $1 AND "membershipId" = $2`,
        [tenantId, membershipId],
      );

      if (validKeys.length > 0) {
        const permissions = await queryAuthSql<{ id: string; key: string }>(
          client,
          `SELECT id, key FROM "Permission"
            WHERE key = ANY($1::text[]) AND "isTenantScoped" = TRUE`,
          [validKeys],
        );

        for (const permission of permissions) {
          await executeAuthSql(
            client,
            `INSERT INTO "MembershipPermission"
                (id, "tenantId", "membershipId", "permissionId",
                 "grantedByUserId", "createdAt")
              VALUES ($1, $2, $3, $4, $5, NOW())
              ON CONFLICT ("membershipId", "permissionId") DO NOTHING`,
            [
              randomUUID(),
              tenantId,
              membershipId,
              permission.id,
              grantedByUserId,
            ],
          );
        }
      }
    };

    if (tx) {
      await run(tx);
    } else {
      await this.database.withTenantTransaction(tenantId, run);
    }

    await this.invalidateMembershipPermissions(tenantId, membershipId);
    return validKeys;
  }

  async getEffectivePermissions(
    tenantId: string,
    membershipId: string,
    role: TenantRole,
  ): Promise<string[]> {
    if (role === 'OWNER' || role === 'ADMIN') {
      return TENANT_PERMISSION_CATALOG.map((entry) => entry.key);
    }

    try {
      const cached = await this.redis.getForTenant(
        tenantId,
        PERMISSION_CACHE_NAMESPACE,
        membershipId,
      );
      if (cached) {
        const parsed = JSON.parse(cached) as unknown;
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (key): key is string =>
              typeof key === 'string' && ALLOWED_TENANT_PERMISSION_KEYS.has(key),
          );
        }
      }
    } catch {
      // Cache unavailable: fall back to the authoritative database query.
    }

    const rows = await this.database.withTenantTransaction(tenantId, (tx) =>
      tx.query<{ key: string }>({
        text: `SELECT p.key
          FROM "MembershipPermission" mp
          JOIN "Permission" p ON p.id = mp."permissionId"
          WHERE mp."tenantId" = $1 AND mp."membershipId" = $2`,
        values: [tenantId, membershipId],
      }),
    );

    const keys = rows.rows
      .map((row) => row.key)
      .filter((key) => ALLOWED_TENANT_PERMISSION_KEYS.has(key))
      .sort();

    try {
      await this.redis.setForTenant(
        tenantId,
        PERMISSION_CACHE_NAMESPACE,
        membershipId,
        JSON.stringify(keys),
        PERMISSION_CACHE_TTL_SECONDS,
      );
    } catch {
      // A cache write failure does not invalidate the database result.
    }

    return keys;
  }

  async invalidateMembershipPermissions(
    tenantId: string,
    membershipId: string,
  ): Promise<void> {
    try {
      await this.redis.delForTenant(
        tenantId,
        PERMISSION_CACHE_NAMESPACE,
        membershipId,
      );
    } catch {
      // Cache invalidation is best-effort.
    }
  }

  async invalidateTenantPermissions(tenantId: string): Promise<void> {
    try {
      await this.redis.invalidateTenantNamespace(
        tenantId,
        PERMISSION_CACHE_NAMESPACE,
      );
    } catch {
      // Cache invalidation is best-effort.
    }
  }
}
