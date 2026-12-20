import { isIP } from 'node:net';
import { ForbiddenException, Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { DatabaseService } from '../database/database.service.js';
import type {
  PlatformRole,
  TenantRole,
} from '../database/enums.js';

export const SPOOFED_TENANT_HEADERS = [
  'x-tenant-id',
  'x-tenant-slug',
  'x-tenant-host',
] as const;

export interface TenantCandidateContext {
  id: string;
  slug: string;
  host: string;
  resolvedBy: 'custom_domain';
}

export interface AuthorizedTenantContext {
  id: string;
  slug: string;
  host: string | null;
  role: TenantRole | null;
  isPublicCandidate: boolean;
}

export interface AuthContext {
  userId: string;
  sessionId?: string;
  platformRole?: PlatformRole;
  membershipId?: string;
  permissions?: string[];
}

export interface AuthenticatedRequest extends Request {
  tenantCandidate?: TenantCandidateContext;
  tenant?: AuthorizedTenantContext;
  auth?: AuthContext;
}

export function assertNoSpoofedTenantHeaders(req: Request): void {
  for (const headerName of SPOOFED_TENANT_HEADERS) {
    const value = req.header(headerName);
    if (value !== undefined && value !== '') {
      throw new ForbiddenException(
        `Client-supplied tenant header "${headerName}" is forbidden.`,
      );
    }
  }
}

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(private readonly database: DatabaseService) {}

  async use(
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    assertNoSpoofedTenantHeaders(req);

    const rawHost = req.header('host');
    const hostname = rawHost ? normalizeRequestHostname(rawHost) : null;
    let candidate = hostname
      ? await this.resolveRegisteredDomain(hostname)
      : null;

    if (!candidate) {
      const originHost = getOriginHostname(req.header('origin'));
      if (originHost && originHost !== hostname) {
        candidate = await this.resolveRegisteredDomain(originHost);
      }
    }

    if (candidate) {
      req.tenantCandidate = candidate;
    }

    next();
  }

  private async resolveRegisteredDomain(
    hostname: string,
  ): Promise<TenantCandidateContext | null> {
    const result = await this.database.query<{
      id: string;
      slug: string;
      type: string;
      status: string;
      verificationStatus: string;
      routingStatus: string;
      sslStatus: string;
      expiresAt: Date | null;
      tenantStatus: string;
    }>({
      text: `SELECT t.id, t.slug, d.type, d.status,
          d."verificationStatus", d."routingStatus", d."sslStatus",
          d."expiresAt", t.status AS "tenantStatus"
        FROM "TenantDomain" d
        JOIN "Tenant" t ON t.id = d."tenantId"
        WHERE d.domain = $1`,
      values: [hostname],
    });
    const domain = result.rows[0];
    if (!domain) {
      return null;
    }

    if (
      domain.type !== 'CUSTOM' ||
      domain.status !== 'ACTIVE' ||
      domain.verificationStatus !== 'VERIFIED' ||
      domain.routingStatus !== 'READY' ||
      domain.sslStatus !== 'ACTIVE' ||
      !domain.expiresAt ||
      domain.expiresAt <= new Date() ||
      domain.tenantStatus !== 'ACTIVE'
    ) {
      throw new ForbiddenException(
        'Custom domain ownership, routing, SSL, or tenant status is not active.',
      );
    }

    return {
      id: domain.id,
      slug: domain.slug,
      host: hostname,
      resolvedBy: 'custom_domain',
    };
  }
}

function getOriginHostname(origin: string | undefined): string | null {
  if (!origin || origin === 'null') {
    return null;
  }
  try {
    const url = new URL(origin);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return url.hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return null;
  }
}

function normalizeRequestHostname(rawHost: string): string {
  const authority = rawHost.trim();
  if (!authority || authority.includes(',') || /[\s/?#@\\]/.test(authority)) {
    throw new ForbiddenException('Malformed Host header.');
  }
  let url: URL;
  try {
    url = new URL(`http://${authority}`);
  } catch {
    throw new ForbiddenException('Malformed Host header.');
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  const bareHostname =
    hostname.startsWith('[') && hostname.endsWith(']')
      ? hostname.slice(1, -1)
      : hostname;
  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    !hostname ||
    (isIP(bareHostname) === 0 &&
      !hostname
        .split('.')
        .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))
  ) {
    throw new ForbiddenException('Malformed Host header.');
  }
  return bareHostname;
}
