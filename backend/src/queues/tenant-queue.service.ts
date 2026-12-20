import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { UnrecoverableError, type JobsOptions, type Queue } from 'bullmq';
import {
  assertValidDatabaseContextId,
  DatabaseService,
} from '../database/database.service.js';

export interface TenantJobPayload<T = Record<string, unknown>> {
  tenantId: string;
  initiatedByUserId?: string;
  data: T;
}

@Injectable()
export class TenantQueueService {
  constructor(
    @InjectQueue('default') private readonly defaultQueue: Queue,
    private readonly database: DatabaseService,
  ) {}

  async verifyTenantJobAuthorization(
    payload: Partial<TenantJobPayload> | undefined,
  ): Promise<{ tenantId: string; initiatedByUserId?: string }> {
    if (!payload || typeof payload.tenantId !== 'string') {
      throw new UnrecoverableError(
        'Missing tenantId in background job payload.',
      );
    }

    const tenantId = assertValidDatabaseContextId(payload.tenantId);

    const tenant = await this.database.query<{ id: string }>({
      text: `SELECT id
        FROM "Tenant"
        WHERE id = $1 AND status = 'ACTIVE'
        LIMIT 1`,
      values: [tenantId],
    });

    if (!tenant.rows[0]) {
      throw new UnrecoverableError(
        `Tenant "${tenantId}" is missing or inactive for background job.`,
      );
    }

    if (payload.initiatedByUserId) {
      const membership = await this.database.withTenantTransaction(
        tenantId,
        async (client) =>
          client.query<{ status: string }>({
            text: `SELECT status
              FROM "TenantMembership"
              WHERE "tenantId" = $1 AND "userId" = $2
              LIMIT 1`,
            values: [tenantId, payload.initiatedByUserId!],
          }),
      );

      if (membership.rows[0]?.status !== 'ACTIVE') {
        throw new UnrecoverableError(
          `Initiating user "${payload.initiatedByUserId}" is not an active member of tenant "${tenantId}".`,
        );
      }
    }

    return {
      tenantId,
      initiatedByUserId: payload.initiatedByUserId,
    };
  }

  async enqueueForTenant<T>(
    jobName: string,
    tenantId: string,
    data: T,
    initiatedByUserId?: string,
    opts?: JobsOptions,
  ) {
    const validTenantId = assertValidDatabaseContextId(tenantId);

    const tenant = await this.database.query<{ id: string }>({
      text: `SELECT id
        FROM "Tenant"
        WHERE id = $1 AND status = 'ACTIVE'
        LIMIT 1`,
      values: [validTenantId],
    });

    if (!tenant.rows[0]) {
      throw new ForbiddenException(
        `Cannot enqueue job for inactive or unknown tenant "${validTenantId}".`,
      );
    }

    if (initiatedByUserId) {
      const membership = await this.database.withTenantTransaction(
        validTenantId,
        async (client) =>
          client.query<{ status: string }>({
            text: `SELECT status
              FROM "TenantMembership"
              WHERE "tenantId" = $1 AND "userId" = $2
              LIMIT 1`,
            values: [validTenantId, initiatedByUserId],
          }),
      );

      if (membership.rows[0]?.status !== 'ACTIVE') {
        throw new ForbiddenException(
          'User does not have active membership to enqueue jobs for this tenant.',
        );
      }
    }

    const payload: TenantJobPayload<T> = {
      tenantId: validTenantId,
      ...(initiatedByUserId ? { initiatedByUserId } : {}),
      data,
    };

    return this.defaultQueue.add(jobName, payload, opts);
  }
}
