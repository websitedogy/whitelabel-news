import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service.js';
import { RedisService } from '../redis/redis.service.js';

@Injectable()
export class CorsOriginService {
  private readonly staticOrigins: Set<string>;
  private readonly isProduction: boolean;

  constructor(
    configService: ConfigService,
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
  ) {
    const rawOrigins =
      configService.get<string>('CORS_ORIGIN') ?? 'http://localhost:3000';
    this.staticOrigins = new Set(
      rawOrigins
        .split(',')
        .map((o) => o.trim().toLowerCase())
        .filter(Boolean),
    );
    this.isProduction = configService.get<string>('NODE_ENV') === 'production';
  }

  async isOriginAllowed(origin: string | undefined): Promise<boolean> {
    if (!origin) {
      return true;
    }

    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      return false;
    }

    if (this.isProduction && parsed.protocol !== 'https:') {
      return false;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }

    const normalizedOrigin = parsed.origin.toLowerCase();
    if (this.staticOrigins.has(normalizedOrigin)) {
      return true;
    }

    const hostname = parsed.hostname.toLowerCase();

    const cacheKey = `platform:cors:domain:${hostname}`;
    try {
      const cached = await this.redis.client.get(cacheKey);
      if (cached === '1') {
        return true;
      }
      if (cached === '0') {
        return false;
      }
    } catch {
      // Fall through to PostgreSQL if Redis cache is temporarily unavailable
    }

    const result = await this.database.query<{
      type: string;
      status: string;
      verificationStatus: string;
      routingStatus: string;
      sslStatus: string;
      expiresAt: Date | null;
      tenantStatus: string;
    }>({
      text: `SELECT d.type, d.status, d."verificationStatus",
          d."routingStatus", d."sslStatus", d."expiresAt",
          t.status AS "tenantStatus"
        FROM "TenantDomain" d
        JOIN "Tenant" t ON t.id = d."tenantId"
        WHERE d.domain = $1`,
      values: [hostname],
    });
    const verifiedDomain = result.rows[0];

    const allowed = Boolean(
      verifiedDomain &&
      verifiedDomain.type === 'CUSTOM' &&
      verifiedDomain.status === 'ACTIVE' &&
      verifiedDomain.verificationStatus === 'VERIFIED' &&
      verifiedDomain.routingStatus === 'READY' &&
      verifiedDomain.sslStatus === 'ACTIVE' &&
      verifiedDomain.expiresAt &&
      verifiedDomain.expiresAt > new Date() &&
      verifiedDomain.tenantStatus === 'ACTIVE',
    );
    try {
      await this.redis.client.set(cacheKey, allowed ? '1' : '0', 'EX', 60);
    } catch {
      // Non-fatal cache write failure
    }

    return allowed;
  }

  async invalidateDomainCache(hostname: string): Promise<void> {
    const normalized = hostname.trim().toLowerCase();
    if (!normalized) {
      return;
    }
    try {
      await this.redis.client.del(`platform:cors:domain:${normalized}`);
    } catch {
      // Non-fatal cache invalidation failure
    }
  }
}
