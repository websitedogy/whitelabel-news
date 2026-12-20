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

function safeLink(value: unknown, key: string): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  const trimmed = value.trim();
  if (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    !trimmed.includes('\\') &&
    !Array.from(trimmed).some((character) => character.charCodeAt(0) < 32)
  ) {
    return trimmed;
  }
  return safeUrl(trimmed, key);
}

function countSetting(
  settings: Record<string, unknown>,
  key: string,
  fallback: number,
  max = 20,
): number {
  const value = settings[key] === undefined ? fallback : settings[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    reject(`${key} must be a number`);
  }
  return Math.max(1, Math.min(max, Math.trunc(value)));
}

function booleanSetting(
  settings: Record<string, unknown>,
  key: string,
  fallback: boolean,
): boolean {
  const value = settings[key] === undefined ? fallback : settings[key];
  if (typeof value !== 'boolean') reject(`${key} must be a boolean`);
  return value;
}

function objectItems(
  value: unknown,
  key: string,
  maxLength: number,
): Record<string, unknown>[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maxLength) {
    reject(`${key} must be an array with at most ${maxLength} items`);
  }
  return value.map((item) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      reject(`${key} items must be objects`);
    }
    return item as Record<string, unknown>;
  });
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

  if (widget.type === 'headline-ticker') {
    return {
      ...widget,
      settings: {
        title: textSetting(settings, 'title', 120) ?? 'Breaking News',
        count: countSetting(settings, 'count', 8),
      },
    };
  }

  if (widget.type === 'newsroom-note') {
    return {
      ...widget,
      settings: { title: textSetting(settings, 'title', 200) ?? '' },
    };
  }

  if (
    widget.type === 'image-banner' ||
    widget.type === 'banner-ad' ||
    widget.type === 'in-feed-ad'
  ) {
    return {
      ...widget,
      settings: {
        title:
          textSetting(settings, 'title', 200) ??
          (widget.type === 'in-feed-ad' ? 'Sponsored' : ''),
        altText: textSetting(settings, 'altText', 300) ?? '',
        imageUrl: safeUrl(settings.imageUrl, 'imageUrl'),
        linkUrl: safeLink(settings.linkUrl, 'linkUrl'),
      },
    };
  }

  if (widget.type === 'logo') {
    return {
      ...widget,
      settings: {
        imageUrl: safeUrl(settings.imageUrl, 'imageUrl'),
        altText: textSetting(settings, 'altText', 300) ?? '',
        linkUrl: safeLink(settings.linkUrl, 'linkUrl') || '/',
      },
    };
  }

  if (widget.type === 'newsletter') {
    return {
      ...widget,
      settings: {
        title: textSetting(settings, 'title', 200) ?? 'Stay informed',
        description: textSetting(settings, 'description', 1000) ?? '',
        buttonText: textSetting(settings, 'buttonText', 60) ?? 'Subscribe',
        actionUrl: safeLink(settings.actionUrl, 'actionUrl'),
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
    const count = countSetting(settings, 'count', 8);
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
    const count = countSetting(settings, 'count', 8);
    const imageRatio =
      settings.imageRatio === '4:3' || settings.imageRatio === '1:1'
        ? settings.imageRatio
        : '16:9';
    const displayStyle =
      settings.displayStyle === 'cards' || settings.displayStyle === 'list'
        ? settings.displayStyle
        : 'grid';
    return {
      ...widget,
      settings: {
        title: textSetting(settings, 'title', 200) ?? 'Latest News',
        categoryId: textSetting(settings, 'categoryId', 100) ?? '',
        count: Math.max(1, Math.min(20, Math.trunc(count))),
        imageRatio,
        displayStyle,
        showImage: booleanSetting(settings, 'showImage', true),
        showAuthor: booleanSetting(settings, 'showAuthor', false),
        showDate: booleanSetting(settings, 'showDate', true),
        showReadMore: booleanSetting(settings, 'showReadMore', false),
      },
    };
  }

  if (
    widget.type === 'opinion' ||
    widget.type === 'editor-picks' ||
    widget.type === 'exclusive-news'
  ) {
    return {
      ...widget,
      settings: {
        title:
          textSetting(settings, 'title', 200) ??
          (widget.type === 'opinion'
            ? 'Opinion'
            : widget.type === 'editor-picks'
              ? 'Editor Picks'
              : 'Exclusive'),
        count: countSetting(settings, 'count', 4),
        tag:
          textSetting(settings, 'tag', 80) ??
          (widget.type === 'editor-picks'
            ? 'editors-pick'
            : widget.type === 'exclusive-news'
              ? 'exclusive'
              : ''),
      },
    };
  }

  if (widget.type === 'category-grid' || widget.type === 'category-feed') {
    return {
      ...widget,
      settings: {
        title:
          textSetting(settings, 'title', 200) ??
          (widget.type === 'category-grid' ? 'Browse sections' : 'Sections'),
        count: countSetting(
          settings,
          'count',
          widget.type === 'category-grid' ? 12 : 4,
        ),
      },
    };
  }

  if (widget.type === 'image-gallery') {
    const items = objectItems(settings.items, 'items', 20).map((item) => ({
      imageUrl: safeUrl(item.imageUrl, 'imageUrl'),
      altText: textSetting(item, 'altText', 300) ?? '',
      title: textSetting(item, 'title', 200) ?? '',
    }));
    return {
      ...widget,
      settings: {
        title: textSetting(settings, 'title', 200) ?? 'Gallery',
        items,
      },
    };
  }

  if (widget.type === 'video-gallery') {
    const items = objectItems(settings.items, 'items', 12).map((item) => ({
      videoUrl: safeUrl(item.videoUrl, 'videoUrl'),
      posterUrl: safeUrl(item.posterUrl, 'posterUrl'),
      title: textSetting(item, 'title', 200) ?? '',
    }));
    return {
      ...widget,
      settings: {
        title: textSetting(settings, 'title', 200) ?? 'Videos',
        items,
      },
    };
  }

  if (widget.type === 'menu' || widget.type === 'breadcrumbs') {
    const settingName = widget.type === 'menu' ? 'menuItems' : 'breadcrumbs';
    const items = objectItems(settings[settingName], settingName, 20).map(
      (item) => ({
        label: textSetting(item, 'label', 100) ?? '',
        href: safeLink(item.href, `${settingName} link`),
      }),
    );
    return {
      ...widget,
      settings: { [settingName]: items },
    };
  }

  if (widget.type === 'text-block') {
    const content = settings.content ?? '';
    if (typeof content !== 'string' || content.length > 10000) {
      reject('content must be plain text no longer than 10,000 characters');
    }
    return {
      ...widget,
      settings: {
        title: textSetting(settings, 'title', 200) ?? '',
        content,
      },
    };
  }

  return widget;
}
