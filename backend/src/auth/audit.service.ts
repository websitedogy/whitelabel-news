import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { executeAuthSql, type AuthSqlTransaction } from './sql-executor.js';

export interface AuditEventInput {
  actorUserId?: string;
  action: string;
  targetType: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly database: DatabaseService) {}

  async recordTenantEvent(
    tenantId: string,
    input: AuditEventInput,
    tx?: AuthSqlTransaction,
  ): Promise<void> {
    const insert = async (client: AuthSqlTransaction) => {
      await executeAuthSql(
        client,
        `INSERT INTO "AuditLog"
          (id, "tenantId", "actorUserId", action, "targetType", "targetId",
           metadata, "ipAddress", "userAgent", "createdAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, NOW())`,
        [
          randomUUID(),
          tenantId,
          input.actorUserId ?? null,
          input.action,
          input.targetType,
          input.targetId ?? null,
          input.metadata === undefined ? null : JSON.stringify(input.metadata),
          input.ipAddress ?? null,
          input.userAgent ?? null,
        ],
      );
    };

    if (tx) {
      await insert(tx);
      return;
    }

    await this.database.withTenantTransaction(tenantId, insert);
  }

  async recordPlatformEvent(
    actorUserId: string,
    input: AuditEventInput & { tenantId?: string | null },
    tx?: AuthSqlTransaction,
  ): Promise<void> {
    const insert = async (client: AuthSqlTransaction) => {
      await executeAuthSql(
        client,
        `INSERT INTO "AuditLog"
          (id, "tenantId", "actorUserId", action, "targetType", "targetId",
           metadata, "ipAddress", "userAgent", "createdAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, NOW())`,
        [
          randomUUID(),
          input.tenantId ?? null,
          actorUserId,
          input.action,
          input.targetType,
          input.targetId ?? null,
          input.metadata === undefined ? null : JSON.stringify(input.metadata),
          input.ipAddress ?? null,
          input.userAgent ?? null,
        ],
      );
    };

    if (tx) {
      await insert(tx);
      return;
    }

    await this.database.withPlatformAdminTransaction(actorUserId, insert);
  }
}
