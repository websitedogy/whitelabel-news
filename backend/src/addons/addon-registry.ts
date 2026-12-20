import { BadRequestException } from '@nestjs/common';

export const ADDON_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type AddonStatus = (typeof ADDON_STATUSES)[number];

export const ADDON_DEFINITIONS = [
  {
    id: 'google-analytics',
    name: 'Google Analytics',
    category: 'Analytics',
    description: 'Measure visits and traffic sources with a GA4 measurement ID.',
    fields: [
      {
        key: 'measurementId',
        label: 'GA4 measurement ID',
        type: 'text',
        placeholder: 'G-XXXXXXXXXX',
        maxLength: 20,
      },
    ],
    defaultConfig: { measurementId: '' },
  },
  {
    id: 'google-adsense',
    name: 'Google AdSense',
    category: 'Advertising',
    description: 'Connect an approved AdSense publisher account.',
    fields: [
      {
        key: 'publisherId',
        label: 'Publisher ID',
        type: 'text',
        placeholder: 'ca-pub-1234567890123456',
        maxLength: 30,
      },
    ],
    defaultConfig: { publisherId: '' },
  },
  {
    id: 'whatsapp-sharing',
    name: 'WhatsApp Sharing',
    category: 'Social',
    description: 'Show a WhatsApp share link on public articles.',
    fields: [],
    defaultConfig: {},
  },
  {
    id: 'newsletter',
    name: 'Newsletter',
    category: 'Marketing',
    description: 'Configure newsletter signup presentation.',
    fields: [
      {
        key: 'title',
        label: 'Signup title',
        type: 'text',
        placeholder: 'Get the latest news',
        maxLength: 100,
      },
      {
        key: 'description',
        label: 'Signup description',
        type: 'text',
        placeholder: 'A short description',
        maxLength: 240,
      },
    ],
    defaultConfig: { title: 'Get the latest news', description: '' },
  },
  {
    id: 'push-notifications',
    name: 'Push Notifications',
    category: 'Engagement',
    description: 'Configure the public VAPID key for browser notifications.',
    fields: [
      {
        key: 'vapidPublicKey',
        label: 'VAPID public key',
        type: 'text',
        placeholder: 'Base64 URL-safe public key',
        maxLength: 200,
      },
    ],
    defaultConfig: { vapidPublicKey: '' },
  },
  {
    id: 'social-media',
    name: 'Social Media',
    category: 'Social',
    description: 'Link to the tenant’s official social accounts.',
    fields: [
      {
        key: 'facebookUrl',
        label: 'Facebook URL',
        type: 'url',
        placeholder: 'https://facebook.com/your-page',
      },
      {
        key: 'instagramUrl',
        label: 'Instagram URL',
        type: 'url',
        placeholder: 'https://instagram.com/your-account',
      },
      {
        key: 'xUrl',
        label: 'X URL',
        type: 'url',
        placeholder: 'https://x.com/your-account',
      },
      {
        key: 'youtubeUrl',
        label: 'YouTube URL',
        type: 'url',
        placeholder: 'https://youtube.com/@your-channel',
      },
    ],
    defaultConfig: {
      facebookUrl: '',
      instagramUrl: '',
      xUrl: '',
      youtubeUrl: '',
    },
  },
  {
    id: 'seo-pro',
    name: 'SEO Pro',
    category: 'SEO',
    description: 'Enable enhanced Open Graph and article structured data.',
    fields: [
      {
        key: 'openGraphEnabled',
        label: 'Enhanced Open Graph metadata',
        type: 'boolean',
      },
      {
        key: 'articleSchemaEnabled',
        label: 'NewsArticle structured data',
        type: 'boolean',
      },
    ],
    defaultConfig: { openGraphEnabled: true, articleSchemaEnabled: true },
  },
  {
    id: 'reader-membership',
    name: 'Reader Membership',
    category: 'Membership',
    description: 'Configure messaging for member-only article previews.',
    fields: [
      {
        key: 'teaser',
        label: 'Membership teaser',
        type: 'text',
        placeholder: 'Support independent local journalism',
        maxLength: 240,
      },
      {
        key: 'ctaLabel',
        label: 'Call-to-action label',
        type: 'text',
        placeholder: 'Become a member',
        maxLength: 50,
      },
    ],
    defaultConfig: {
      teaser: 'Support independent local journalism',
      ctaLabel: 'Become a member',
    },
  },
  {
    id: 'video-integration',
    name: 'Video Integration',
    category: 'Media',
    description: 'Allow supported YouTube and Vimeo video embeds.',
    fields: [
      {
        key: 'youtubeEnabled',
        label: 'YouTube embeds',
        type: 'boolean',
      },
      {
        key: 'vimeoEnabled',
        label: 'Vimeo embeds',
        type: 'boolean',
      },
    ],
    defaultConfig: { youtubeEnabled: true, vimeoEnabled: true },
  },
] as const;

export const ADDON_IDS = ADDON_DEFINITIONS.map((definition) => definition.id);
export type AddonId = (typeof ADDON_DEFINITIONS)[number]['id'];
export type AddonConfig = Record<string, string | boolean>;

const DEFINITION_BY_ID = new Map(
  ADDON_DEFINITIONS.map((definition) => [definition.id, definition]),
);

const SOCIAL_HOSTS: Record<string, string[]> = {
  facebookUrl: ['facebook.com', 'www.facebook.com'],
  instagramUrl: ['instagram.com', 'www.instagram.com'],
  xUrl: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
  youtubeUrl: ['youtube.com', 'www.youtube.com', 'youtu.be'],
};

function assertObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new BadRequestException('Addon settings must be an object.');
  }
  return value as Record<string, unknown>;
}

function validateHttpsUrl(value: unknown, key: string): string {
  if (value === '') return '';
  if (typeof value !== 'string' || value.length > 2048) {
    throw new BadRequestException(`${key} must be a URL no longer than 2048 characters.`);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BadRequestException(`${key} must be a valid HTTPS URL.`);
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    !SOCIAL_HOSTS[key]?.includes(url.hostname.toLowerCase())
  ) {
    throw new BadRequestException(`${key} must use its official HTTPS domain.`);
  }
  return url.toString();
}

export function getAddonDefinition(id: string) {
  return DEFINITION_BY_ID.get(id as AddonId);
}

export function sanitizeAddonConfig(
  id: string,
  value: unknown,
  enabled: boolean,
): AddonConfig {
  const definition = getAddonDefinition(id);
  if (!definition) {
    throw new BadRequestException('Addon is not part of the platform registry.');
  }
  const config = assertObject(value);
  const fields = definition.fields as readonly {
    key: string;
    type: string;
    maxLength?: number;
  }[];
  const allowedKeys = new Set(fields.map((field) => field.key));
  const unknownKey = Object.keys(config).find((key) => !allowedKeys.has(key));
  if (unknownKey) {
    throw new BadRequestException(
      `Unsupported setting "${unknownKey}" for addon "${id}".`,
    );
  }

  const sanitized: AddonConfig = {};
  const defaultConfig: Record<string, unknown> = definition.defaultConfig;
  for (const field of fields) {
    const raw = config[field.key];
    if (raw === undefined) {
      const defaultValue = defaultConfig[field.key];
      sanitized[field.key] =
        typeof defaultValue === 'string' || typeof defaultValue === 'boolean'
          ? defaultValue
          : '';
      continue;
    }

    if (field.type === 'boolean') {
      if (typeof raw !== 'boolean') {
        throw new BadRequestException(`${field.key} must be a boolean.`);
      }
      sanitized[field.key] = raw;
      continue;
    }
    if (typeof raw !== 'string') {
      throw new BadRequestException(`${field.key} must be a string.`);
    }
    if (field.maxLength && raw.length > field.maxLength) {
      throw new BadRequestException(
        `${field.key} must be no longer than ${field.maxLength} characters.`,
      );
    }
    const text = raw.trim();
    if (id === 'google-analytics' && text && !/^G-[A-Z0-9]{6,16}$/.test(text)) {
      throw new BadRequestException('Enter a valid GA4 measurement ID.');
    }
    if (id === 'google-adsense' && text && !/^ca-pub-\d{16}$/.test(text)) {
      throw new BadRequestException('Enter a valid AdSense publisher ID.');
    }
    if (id === 'push-notifications' && text && !/^[A-Za-z0-9_-]{80,200}$/.test(text)) {
      throw new BadRequestException('Enter a valid URL-safe VAPID public key.');
    }
    sanitized[field.key] =
      field.type === 'url' ? validateHttpsUrl(text, field.key) : text;
  }

  if (enabled && id === 'google-analytics' && !sanitized.measurementId) {
    throw new BadRequestException('A GA4 measurement ID is required to enable this addon.');
  }
  if (enabled && id === 'google-adsense' && !sanitized.publisherId) {
    throw new BadRequestException('An AdSense publisher ID is required to enable this addon.');
  }
  if (enabled && id === 'push-notifications' && !sanitized.vapidPublicKey) {
    throw new BadRequestException('A VAPID public key is required to enable this addon.');
  }
  return sanitized;
}

export function isAddonId(value: string): value is AddonId {
  return DEFINITION_BY_ID.has(value as AddonId);
}
