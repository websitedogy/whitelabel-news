import { BadRequestException } from '@nestjs/common';
import type { PageBuilderWidgetConfig } from '../homepage-layout/homepage-layout.config.js';
import { sanitizeWidgetSettings } from './widget-settings-sanitizer.js';

describe('sanitizeWidgetSettings', () => {
  it('sanitizes image banner settings', () => {
    const widget: PageBuilderWidgetConfig = {
      id: 'banner',
      type: 'image-banner',
      settings: {
        title: '  Advertisement  ',
        altText: 'Product image',
        imageUrl: 'https://example.com/banner.png',
        linkUrl: 'https://example.com/',
      },
    };
    expect(sanitizeWidgetSettings(widget).settings).toEqual({
      title: 'Advertisement',
      altText: 'Product image',
      imageUrl: 'https://example.com/banner.png',
      linkUrl: 'https://example.com/',
    });
  });

  it('allows only known social platforms and safe URLs', () => {
    const widget: PageBuilderWidgetConfig = {
      id: 'social',
      type: 'social-links',
      settings: {
        socialLinks: [
          { label: 'Facebook', url: 'https://facebook.com/example' },
          { label: 'Unknown', url: 'https://example.com' },
        ],
      },
    };
    expect(() => sanitizeWidgetSettings(widget)).toThrow(BadRequestException);
  });

  it('rejects script-rich HTML content', () => {
    const widget: PageBuilderWidgetConfig = {
      id: 'html',
      type: 'html-content',
      settings: {
        title: 'About',
        content: '<p>Safe</p><script>alert(1)</script>',
      },
    };
    expect(() => sanitizeWidgetSettings(widget)).toThrow(BadRequestException);
  });

  it('bounds trending and latest widget counts', () => {
    const trending: PageBuilderWidgetConfig = {
      id: 'trending',
      type: 'trending-news',
      settings: { title: 'Top', count: 999, sort: 'popular' },
    };
    const latest: PageBuilderWidgetConfig = {
      id: 'latest',
      type: 'latest-stories',
      settings: {
        title: 'Latest',
        categoryId: 'category-1',
        count: -5,
        imageRatio: '4:3',
        displayStyle: 'cards',
      },
    };
    expect(sanitizeWidgetSettings(trending).settings.count).toBe(20);
    expect(sanitizeWidgetSettings(latest).settings.count).toBe(1);
  });
});
