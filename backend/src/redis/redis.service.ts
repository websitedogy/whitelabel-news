import {
  ForbiddenException,
  Injectable,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { assertValidDatabaseContextId } from '../database/database.service.js';

const NAMESPACE_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const KEY_SEGMENT_PATTERN = /^[a-zA-Z0-9._:-]{1,256}$/;

@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;
  private readonly logger = new Logger(RedisService.name);

  constructor(configService: ConfigService) {
    const host = configService.get<string>('REDIS_HOST') ?? 'localhost';
    const port = Number(configService.get<string>('REDIS_PORT') ?? 6379);
    const password = configService.get<string>('REDIS_PASSWORD') || undefined;

    this.client = new Redis({
      host,
      port,
      password,
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });

    this.client.on('error', (err) => {
      this.logger.error(`Redis error: ${err.message}`);
    });
  }

  buildTenantKey(tenantId: string, namespace: string, key: string): string {
    const validTenantId = assertValidDatabaseContextId(tenantId);

    if (!NAMESPACE_PATTERN.test(namespace)) {
      throw new ForbiddenException('Invalid cache namespace.');
    }
    if (
      !KEY_SEGMENT_PATTERN.test(key) ||
      key.includes('*') ||
      key.includes('?') ||
      key.includes('..')
    ) {
      throw new ForbiddenException('Invalid cache key.');
    }

    return `tenant:${validTenantId}:${namespace}:${key}`;
  }

  async getForTenant(
    tenantId: string,
    namespace: string,
    key: string,
  ): Promise<string | null> {
    const scopedKey = this.buildTenantKey(tenantId, namespace, key);
    return this.client.get(scopedKey);
  }

  async setForTenant(
    tenantId: string,
    namespace: string,
    key: string,
    value: string,
    ttlSeconds?: number,
  ): Promise<'OK'> {
    const scopedKey = this.buildTenantKey(tenantId, namespace, key);
    if (ttlSeconds && ttlSeconds > 0) {
      return this.client.set(scopedKey, value, 'EX', ttlSeconds);
    }
    return this.client.set(scopedKey, value);
  }

  async delForTenant(
    tenantId: string,
    namespace: string,
    key: string,
  ): Promise<number> {
    const scopedKey = this.buildTenantKey(tenantId, namespace, key);
    return this.client.del(scopedKey);
  }

  async invalidateTenantNamespace(
    tenantId: string,
    namespace: string,
  ): Promise<number> {
    const validTenantId = assertValidDatabaseContextId(tenantId);
    if (!NAMESPACE_PATTERN.test(namespace)) {
      throw new ForbiddenException('Invalid cache namespace.');
    }

    const prefix = `tenant:${validTenantId}:${namespace}:`;
    const matchPattern = `${prefix}*`;
    let cursor = '0';
    let deletedCount = 0;

    do {
      const [nextCursor, keys] = await this.client.scan(
        cursor,
        'MATCH',
        matchPattern,
        'COUNT',
        100,
      );
      cursor = nextCursor;

      const ownedKeys = keys.filter((k) => k.startsWith(prefix));
      if (ownedKeys.length > 0) {
        deletedCount += await this.client.unlink(...ownedKeys);
      }
    } while (cursor !== '0');

    return deletedCount;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status !== 'end') {
      await this.client.quit();
    }
  }
}
