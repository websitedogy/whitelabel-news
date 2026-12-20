import { BadRequestException } from '@nestjs/common';
import type { PageBuilderWidgetConfig } from '../homepage-layout/homepage-layout.config.js';
import { PAGE_BUILDER_WIDGET_REGISTRY } from '../homepage-layout/homepage-layout.config.js';

function reject(message: string): never {
  throw new BadRequestException(`Invalid widget settings: ${message}`);
}

function textSetting(
  settings: Record<string, unknown>,
  key: string,
  maxLength: number,
): unknown {
  if (settings[key] === undefined) return undefined;
  if (typeof settings[key] !== 'string') {
    reject(`${key} must be a string`);
  }
  const value = (settings[key] as string).trim();
  if (value.length > maxLength) {
    reject(`${key} must be no longer than ${maxLength} characters`);
  }
  return value;
}

function safeUrl(value: unknown, key: string): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
      reject(`${key} must use http or https`);
    }
    return url.toString();
  } catch {
    reject(`${key} must be a valid URL`);
  }
}

function sanitizeRichHtml(value: unknown): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') reject('content must be a string');
  if (value.length > 20000) reject('content must be no longer than 20,000 characters');
  const normalized = value.toLowerCase();
  if (
    /<(script|style|iframe|object|embed|svg|math)\b/i.test(normalized) ||
    /\bon[a-z0-9_-]+\s*=|javascript\s*:|data\s*:/i.test(normalized)
  ) {
    reject('content contains disallowed HTML');
  }
  return value;
}

export function sanitizeWidgetSettings(
  widget: PageBuilderWidgetConfig,
): PageBuilderWidgetConfig {
  const registryEntry = PAGE_BUILDER_WIDGET_REGISTRY[widget.type];
  if (!registryEntry) reject(`widget type "${widget.type}" is not registered`);
  if (
    widget.version !== undefined &&
    !registryEntry.compatibleVersions.includes(widget.version)
  ) {
    reject(`widget "${widget.id}" version is incompatible`);
  }
  const settings = widget.settings ?? {};

  if (widget.type === 'image-banner') {
    return {
      ...widget,
      settings: {
        title: textSetting(settings, 'title', 200) ?? '',
        altText: textSetting(settings, 'altText', 300) ?? '',
        imageUrl: safeUrl(settings.imageUrl, 'imageUrl'),
        linkUrl: safeUrl(settings.linkUrl, 'linkUrl'),
      },
    };
  }

  if (widget.type === 'social-links') {
    if (!Array.isArray(settings.socialLinks)) {
      return { ...widget, settings: { socialLinks: [] } };
    }
    if (settings.socialLinks.length > 10) reject('social links may contain at most 10 links');
    const allowedLabels = new Set([
      'Facebook',
      'X',
      'Instagram',
      'YouTube',
      'LinkedIn',
    ]);
    const socialLinks = settings.socialLinks.map((item) => {
      if (typeof item !== 'object' || item === null) reject('social link must be an object');
      const record = item as Record<string, unknown>;
      if (typeof record.label !== 'string' || !allowedLabels.has(record.label)) {
        reject('social link platform is not allowed');
      }
      return {
        label: record.label,
        url: safeUrl(record.url, `${record.label} URL`),
      };
    }).filter((item) => item.url);
    return { ...widget, settings: { socialLinks } };
  }

  if (widget.type === 'html-content') {
    return {
      ...widget,
      settings: {
        title: textSetting(settings, 'title', 200) ?? '',
        content: sanitizeRichHtml(settings.content),
      },
    };
  }

  if (widget.type === 'trending-news') {
    const count = typeof settings.count === 'number' ? settings.count : 8;
    const sort = settings.sort === 'popular' ? 'popular' : 'newest';
    return {
      ...widget,
      settings: {
        title: textSetting(settings, 'title', 200) ?? 'Trending News',
        count: Math.max(1, Math.min(20, Math.trunc(count))),
        sort,
      },
    };
  }

  if (widget.type === 'latest-stories') {
    const count = typeof settings.count === 'number' ? settings.count : 8;
    const imageRatio =
      settings.imageRatio === '4:3' || settings.imageRatio === '1:1'
        ? settings.imageRatio
        : '16:9';
    const displayStyle =
      settings.displayStyle === 'cards' ? 'cards' : 'grid';
    return {
      ...widget,
      settings: {
        title: textSetting(settings, 'title', 200) ?? 'Latest News',
        categoryId: textSetting(settings, 'categoryId', 100) ?? '',
        count: Math.max(1, Math.min(20, Math.trunc(count))),
        imageRatio,
        displayStyle,
      },
    };
  }

  return widget;
}
