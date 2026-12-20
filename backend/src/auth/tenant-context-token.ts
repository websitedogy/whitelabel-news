import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

export const TENANT_CONTEXT_COOKIE_NAME = 'wl_tenant_ctx';
export const TENANT_CONTEXT_TTL_SECONDS = 12 * 60 * 60; // 12 hours

interface TenantContextTokenPayload {
  tenantId: string;
  userId: string;
  exp: number;
}

export function deriveSigningSecret(rawSecret: string): Buffer {
  return createHash('sha256')
    .update(`whitelabel-tenant-ctx:${rawSecret}`)
    .digest();
}

export function signTenantContextToken(
  tenantId: string,
  userId: string,
  secret: string,
  ttlSeconds = TENANT_CONTEXT_TTL_SECONDS,
): string {
  const payload: TenantContextTokenPayload = {
    tenantId,
    userId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const key = deriveSigningSecret(secret);
  const sig = createHmac('sha256', key)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifyTenantContextToken(
  token: string,
  expectedUserId: string,
  secret: string,
): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) {
    return null;
  }

  const key = deriveSigningSecret(secret);
  const expectedSig = createHmac('sha256', key)
    .update(encodedPayload)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Partial<TenantContextTokenPayload>;

    if (
      typeof parsed.tenantId !== 'string' ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    if (parsed.userId !== expectedUserId) {
      return null;
    }

    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return parsed.tenantId;
  } catch {
    return null;
  }
}

export function readCookieFromRequest(
  req: Request,
  cookieName: string,
): string | undefined {
  const cookieHeader = req.header('cookie');
  if (!cookieHeader) {
    return undefined;
  }

  for (const segment of cookieHeader.split(';')) {
    const idx = segment.indexOf('=');
    if (idx === -1) {
      continue;
    }
    const name = segment.slice(0, idx).trim();
    if (name === cookieName) {
      return decodeURIComponent(segment.slice(idx + 1).trim());
    }
  }

  return undefined;
}
