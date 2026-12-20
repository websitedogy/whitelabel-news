import { BadRequestException } from '@nestjs/common';

export interface TenantSeoSettings {
  title: string;
  description: string;
  socialImageUrl: string;
  robots: 'index,follow' | 'noindex,nofollow';
  sitemapEnabled: boolean;
  twitterHandle: string;
  newsSitemapEnabled: boolean;
  newsPublicationName: string;
}

export const DEFAULT_TENANT_SEO_SETTINGS: TenantSeoSettings = {
  title: '',
  description: '',
  socialImageUrl: '',
  robots: 'index,follow',
  sitemapEnabled: true,
  twitterHandle: '',
  newsSitemapEnabled: false,
  newsPublicationName: '',
};

const SEO_SETTING_KEYS = new Set<keyof TenantSeoSettings>(
  Object.keys(DEFAULT_TENANT_SEO_SETTINGS) as Array<keyof TenantSeoSettings>,
);

export function normalizeTenantSeoSettings(value: unknown): TenantSeoSettings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ...DEFAULT_TENANT_SEO_SETTINGS };
  }
  const input = value as Record<string, unknown>;
  const imageUrl = typeof input.socialImageUrl === 'string'
    ? input.socialImageUrl.trim()
    : '';
  let socialImageUrl = '';
  if (imageUrl) {
    try {
      const parsed = new URL(imageUrl);
      if (
        parsed.protocol === 'https:' &&
        !parsed.username &&
        !parsed.password
      ) {
        socialImageUrl = parsed.toString();
      }
    } catch {
      socialImageUrl = '';
    }
  }
  const twitterHandle =
    typeof input.twitterHandle === 'string' &&
    /^@?[A-Za-z0-9_]{1,15}$/.test(input.twitterHandle.trim())
      ? input.twitterHandle.trim().replace(/^@/, '')
      : '';
  return {
    title:
      typeof input.title === 'string'
        ? input.title.trim().slice(0, 70)
        : DEFAULT_TENANT_SEO_SETTINGS.title,
    description:
      typeof input.description === 'string'
        ? input.description.trim().slice(0, 160)
        : DEFAULT_TENANT_SEO_SETTINGS.description,
    socialImageUrl,
    robots:
      input.robots === 'noindex,nofollow'
        ? 'noindex,nofollow'
        : DEFAULT_TENANT_SEO_SETTINGS.robots,
    sitemapEnabled: input.sitemapEnabled !== false,
    twitterHandle,
    newsSitemapEnabled: input.newsSitemapEnabled === true,
    newsPublicationName:
      typeof input.newsPublicationName === 'string'
        ? input.newsPublicationName.trim().slice(0, 100)
        : DEFAULT_TENANT_SEO_SETTINGS.newsPublicationName,
  };
}

export function validateTenantSeoSettingsPatch(
  value: Record<string, unknown>,
): void {
  const unknownKey = Object.keys(value).find(
    (key) => !SEO_SETTING_KEYS.has(key as keyof TenantSeoSettings),
  );
  if (unknownKey) {
    throw new BadRequestException(`Unsupported SEO setting "${unknownKey}".`);
  }
  if (
    typeof value.socialImageUrl === 'string' &&
    value.socialImageUrl.trim()
  ) {
    let parsed: URL;
    try {
      parsed = new URL(value.socialImageUrl);
    } catch {
      throw new BadRequestException('Social image must be an absolute HTTPS URL.');
    }
    if (
      parsed.protocol !== 'https:' ||
      parsed.username ||
      parsed.password
    ) {
      throw new BadRequestException('Social image must use HTTPS.');
    }
  }
  if (
    typeof value.twitterHandle === 'string' &&
    value.twitterHandle.trim() &&
    !/^@?[A-Za-z0-9_]{1,15}$/.test(value.twitterHandle.trim())
  ) {
    throw new BadRequestException('Enter a valid X/Twitter username.');
  }
  if (
    value.newsSitemapEnabled === true &&
    (typeof value.newsPublicationName !== 'string' ||
      value.newsPublicationName.trim().length === 0)
  ) {
    throw new BadRequestException(
      'A publication name is required when the Google News sitemap is enabled.',
    );
  }
}
