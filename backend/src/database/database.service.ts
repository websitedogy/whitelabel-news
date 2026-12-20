import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';
import {
  type Pool,
  type PoolClient,
  type QueryConfig,
  type QueryResult,
  type QueryResultRow,
} from 'pg';

export const POSTGRES_POOL = Symbol('POSTGRES_POOL');

const CONTEXT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

export function assertValidDatabaseContextId(id: string): string {
  if (!id || !CONTEXT_ID_PATTERN.test(id)) {
    throw new ForbiddenException('Invalid or missing database context id.');
  }
  return id;
}

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);

  constructor(@Inject(POSTGRES_POOL) private readonly pool: Pool) {}

  query<
    Row extends QueryResultRow = QueryResultRow,
    Values extends unknown[] = unknown[],
  >(config: QueryConfig<Values>): Promise<QueryResult<Row>> {
    return this.pool.query<Row, Values>(config);
  }

  async withTenantTransaction<T>(
    tenantId: string,
    callback: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const validTenantId = assertValidDatabaseContextId(tenantId);
    return this.withTransaction(async (client) => {
      await client.query({
        text: "SELECT set_config('app.current_tenant_id', $1, true)",
        values: [validTenantId],
      });
      return callback(client);
    });
  }

  async withUserDiscoveryTransaction<T>(
    userId: string,
    email: string | null,
    callback: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const validUserId = assertValidDatabaseContextId(userId);
    const safeEmail = email?.trim().toLowerCase() ?? '';

    return this.withTransaction(async (client) => {
      await client.query({
        text: `SELECT
          set_config('app.current_tenant_id', '', true),
          set_config('app.platform_role', '', true),
          set_config('app.current_user_id', $1, true),
          set_config('app.current_user_email', $2, true)`,
        values: [validUserId, safeEmail],
      });
      return callback(client);
    });
  }

  async withPlatformAdminTransaction<T>(
    actorUserId: string,
    callback: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const validActorId = assertValidDatabaseContextId(actorUserId);

    return this.withTransaction(async (client) => {
      const result = await client.query<{
        platformRole: string;
        status: string;
        deletedAt: Date | null;
      }>({
        text: `SELECT "platformRole", status, "deletedAt"
          FROM "User"
          WHERE id = $1`,
        values: [validActorId],
      });
      const actor = result.rows[0];

      if (
        !actor ||
        actor.deletedAt ||
        actor.status !== 'ACTIVE' ||
        actor.platformRole !== 'PLATFORM_SUPER_ADMIN'
      ) {
        throw new ForbiddenException(
          'Platform Super Admin privileges required.',
        );
      }

      await client.query({
        text: "SELECT set_config('app.platform_role', 'PLATFORM_SUPER_ADMIN', true)",
      });
      return callback(client);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  private async withTransaction<T>(
    callback: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    let transactionStarted = false;

    try {
      await client.query('BEGIN');
      transactionStarted = true;
      const result = await callback(client);
      await client.query('COMMIT');
      transactionStarted = false;
      return result;
    } catch (error) {
      if (transactionStarted) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          this.logger.error(
            'PostgreSQL rollback failed.',
            rollbackError instanceof Error ? rollbackError.name : undefined,
          );
        }
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
