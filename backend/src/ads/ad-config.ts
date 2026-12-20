import { BadRequestException } from '@nestjs/common';
import type { PoolClient } from 'pg';

export const AD_PLACEMENTS = [
  'header',
  'below-navigation',
  'homepage-banner',
  'sidebar',
  'in-article',
  'between-articles',
  'footer',
  'mobile',
] as const;

export type AdPlacement = (typeof AD_PLACEMENTS)[number];
export type AdDeviceTarget = 'all' | 'desktop' | 'mobile';

export interface TenantAdSlot {
  [key: string]: unknown;
  id: string;
  name: string;
  placement: AdPlacement;
  imageUrl: string;
  linkUrl: string;
  altText: string;
  enabled: boolean;
  deviceTarget: AdDeviceTarget;
}

function reject(message: string): never {
  throw new BadRequestException(`Invalid advertisement: ${message}`);
}

function safeUrl(value: unknown, key: string, required = false): string {
  if (typeof value !== 'string' || !value.trim()) {
    if (required) reject(`${key} is required`);
    return '';
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    reject(`${key} must be a valid HTTP or HTTPS URL`);
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    reject(`${key} must use a safe HTTP or HTTPS URL`);
  }
  return url.toString();
}

function normalizePlacement(value: unknown): AdPlacement {
  const legacyPlacement =
    value === 'article'
      ? 'in-article'
      : value === 'homepage'
        ? 'homepage-banner'
        : value;
  if (
    typeof legacyPlacement !== 'string' ||
    !AD_PLACEMENTS.includes(legacyPlacement as AdPlacement)
  ) {
    reject('placement is not supported');
  }
  return legacyPlacement as AdPlacement;
}

export function sanitizeTenantAds(
  value: unknown,
  allowedPlacements: readonly string[],
  filterDisallowed = false,
): TenantAdSlot[] {
  if (!Array.isArray(value) || value.length > 100) {
    reject('slots must be an array with no more than 100 entries');
  }
  const allowed = new Set(allowedPlacements);
  const ids = new Set<string>();
  const slots = value.map((item) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      reject('slot entries must be objects');
    }
    const slot = item as Record<string, unknown>;
    if (
      typeof slot.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(slot.id)
    ) {
      reject('slot ID must be alphanumeric, underscore, or dash');
    }
    if (ids.has(slot.id)) reject(`duplicate slot ID "${slot.id}"`);
    ids.add(slot.id);
    if (typeof slot.name !== 'string' || slot.name.trim().length > 120) {
      reject('slot name must be a string no longer than 120 characters');
    }
    const placement = normalizePlacement(slot.placement);
    if (!allowed.has(placement) && !filterDisallowed) {
      reject(`placement "${placement}" is not available on this tenant plan`);
    }
    const deviceTarget =
      slot.deviceTarget === undefined ? 'all' : slot.deviceTarget;
    if (
      deviceTarget !== 'all' &&
      deviceTarget !== 'desktop' &&
      deviceTarget !== 'mobile'
    ) {
      reject('deviceTarget must be all, desktop, or mobile');
    }
    if (slot.enabled !== undefined && typeof slot.enabled !== 'boolean') {
      reject('enabled must be a boolean');
    }
    if (slot.altText !== undefined && typeof slot.altText !== 'string') {
      reject('altText must be a string');
    }
    if (typeof slot.altText === 'string' && slot.altText.length > 300) {
      reject('altText must be no longer than 300 characters');
    }
    return {
      id: slot.id,
      name: slot.name.trim(),
      placement,
      imageUrl: safeUrl(slot.imageUrl, 'imageUrl'),
      linkUrl: safeUrl(slot.linkUrl, 'linkUrl'),
      altText: typeof slot.altText === 'string' ? slot.altText.trim() : '',
      enabled: slot.enabled !== false,
      deviceTarget: deviceTarget as AdDeviceTarget,
    };
  });
  return filterDisallowed
    ? slots.filter((slot) => allowed.has(slot.placement) && slot.enabled)
    : slots;
}

export async function getEffectiveAdPlacements(
  tx: PoolClient,
  tenantId: string,
): Promise<string[]> {
  const result = await tx.query<{
    planPlacements: string[] | null;
    tenantPlacements: string[] | null;
  }>({
    text: `SELECT p."allowedAdPlacements" AS "planPlacements",
        policy."allowedPlacements" AS "tenantPlacements"
      FROM "TenantSubscription" s
      JOIN "Plan" p ON p.id = s."planId"
      LEFT JOIN "TenantAdPolicy" policy ON policy."tenantId" = s."tenantId"
      WHERE s."tenantId" = $1 AND s.status IN ('ACTIVE', 'TRIAL')
      ORDER BY s."createdAt" DESC
      LIMIT 1`,
    values: [tenantId],
  });
  const row = result.rows[0];
  const planPlacements = row?.planPlacements ?? [];
  if (!row?.tenantPlacements) return planPlacements;
  const tenantPlacements = new Set(row.tenantPlacements);
  return planPlacements.filter((placement) => tenantPlacements.has(placement));
}
