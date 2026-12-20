import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { RedisService } from '../redis/redis.service.js';
import { MeilisearchService } from '../search/meilisearch.service.js';

export type DependencyStatus = 'up' | 'down';

export interface ReadinessResult {
  status: 'ready' | 'not_ready';
  checks: {
    postgres: DependencyStatus;
    redis: DependencyStatus;
    meilisearch: DependencyStatus;
  };
}

const PROBE_TIMEOUT_MS = 2000;

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Probe timed out'));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error: unknown) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

@Injectable()
export class HealthService {
  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly meilisearch: MeilisearchService,
  ) {}

  async checkReadiness(): Promise<ReadinessResult> {
    const [postgres, redis, meilisearch] = await Promise.all([
      this.probePostgres(),
      this.probeRedis(),
      this.probeMeilisearch(),
    ]);

    const ready = postgres === 'up' && redis === 'up' && meilisearch === 'up';

    return {
      status: ready ? 'ready' : 'not_ready',
      checks: {
        postgres,
        redis,
        meilisearch,
      },
    };
  }

  private async probePostgres(): Promise<DependencyStatus> {
    try {
      await withTimeout(
        this.database.query({ text: 'SELECT 1' }),
        PROBE_TIMEOUT_MS,
      );
      return 'up';
    } catch {
      return 'down';
    }
  }

  private async probeRedis(): Promise<DependencyStatus> {
    try {
      const pong = await withTimeout(
        this.redis.client.ping(),
        PROBE_TIMEOUT_MS,
      );
      return pong === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  private async probeMeilisearch(): Promise<DependencyStatus> {
    try {
      const health = await withTimeout(
        this.meilisearch.client.health(),
        PROBE_TIMEOUT_MS,
      );
      return health.status === 'available' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }
}
