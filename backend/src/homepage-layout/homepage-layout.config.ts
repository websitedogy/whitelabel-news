export const HOMEPAGE_THEME_IDS = ['modern', 'classic', 'magazine'] as const;

export type HomepageThemeId = (typeof HOMEPAGE_THEME_IDS)[number];

export const HOMEPAGE_LOCALES = ['te-IN', 'en-US'] as const;
export type HomepageLocale = (typeof HOMEPAGE_LOCALES)[number];

export const HOMEPAGE_WIDGET_TYPES = [
  'headline-ticker',
  'featured-story',
  'latest-stories',
  'category-feed',
  'newsroom-note',
] as const;

export type HomepageWidgetType = (typeof HOMEPAGE_WIDGET_TYPES)[number];

export const PAGE_BUILDER_WIDGET_TYPES = [
  'headline-ticker',
  'featured-story',
  'latest-stories',
  'category-feed',
  'newsroom-note',
  'trending-news',
  'image-banner',
  'social-links',
  'html-content',
] as const;

export type PageBuilderWidgetType =
  (typeof PAGE_BUILDER_WIDGET_TYPES)[number];

export interface PageBuilderWidgetConfig {
  id: string;
  type: PageBuilderWidgetType;
  settings: Record<string, unknown>;
}

export interface PageBuilderColumnConfig {
  id: string;
  width: number;
  widgets: PageBuilderWidgetConfig[];
}

export interface PageBuilderRowConfig {
  id: string;
  columns: PageBuilderColumnConfig[];
  gap?: number;
  background?: string | null;
}

export interface PageBuilderCanvasConfig {
  rows: PageBuilderRowConfig[];
  customCss?: string;
}

export interface HomepageWidgetConfig {
  type: HomepageWidgetType;
  enabled: boolean;
}

export interface HomepageLayoutConfig {
  themeId: HomepageThemeId;
  locale: HomepageLocale;
  widgets: HomepageWidgetConfig[];
  breakingStories: string[];
  canvas?: PageBuilderCanvasConfig | null;
  publishedCanvas?: PageBuilderCanvasConfig | null;
}

export const DEFAULT_HOMEPAGE_LAYOUT: HomepageLayoutConfig = {
  themeId: 'modern',
  locale: 'te-IN',
  breakingStories: [],
  canvas: { rows: [], customCss: '' },
  publishedCanvas: { rows: [], customCss: '' },
  widgets: [
    { type: 'headline-ticker', enabled: true },
    { type: 'featured-story', enabled: true },
    { type: 'latest-stories', enabled: true },
    { type: 'category-feed', enabled: false },
    { type: 'newsroom-note', enabled: false },
  ],
};
