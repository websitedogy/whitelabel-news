export const HOMEPAGE_THEME_IDS = ['modern', 'classic', 'magazine'] as const;

export type HomepageThemeId = (typeof HOMEPAGE_THEME_IDS)[number];

export interface NewsThemeTemplate {
  id: HomepageThemeId;
  name: string;
  category: 'General' | 'Digital' | 'Broadcast' | 'Premium';
  header: 'compact' | 'centered' | 'magazine';
  footer: 'standard' | 'editorial' | 'minimal';
  articleTemplate: 'classic' | 'immersive' | 'compact';
  categoryTemplate: 'grid' | 'list' | 'editorial';
  breakpoints: { mobile: number; tablet: number; desktop: number };
  allowedPlanSlugs: string[];
}

export const NEWS_THEME_TEMPLATES: NewsThemeTemplate[] = [
  {
    id: 'modern',
    name: 'Modern Newsroom',
    category: 'Digital',
    header: 'compact',
    footer: 'standard',
    articleTemplate: 'immersive',
    categoryTemplate: 'grid',
    breakpoints: { mobile: 620, tablet: 800, desktop: 1220 },
    allowedPlanSlugs: ['free', 'starter', 'professional', 'enterprise'],
  },
  {
    id: 'classic',
    name: 'Classic Press',
    category: 'General',
    header: 'centered',
    footer: 'editorial',
    articleTemplate: 'classic',
    categoryTemplate: 'list',
    breakpoints: { mobile: 620, tablet: 800, desktop: 1220 },
    allowedPlanSlugs: ['starter', 'professional', 'enterprise'],
  },
  {
    id: 'magazine',
    name: 'Magazine',
    category: 'Premium',
    header: 'magazine',
    footer: 'minimal',
    articleTemplate: 'immersive',
    categoryTemplate: 'editorial',
    breakpoints: { mobile: 620, tablet: 800, desktop: 1220 },
    allowedPlanSlugs: ['professional', 'enterprise'],
  },
];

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

export interface PageBuilderWidgetRegistryEntry {
  identifier: PageBuilderWidgetType;
  displayName: string;
  version: 1;
  compatibleVersions: readonly number[];
  defaultSettings: Record<string, unknown>;
  configurationSchema: Record<
    string,
    'string' | 'number' | 'boolean' | 'string[]' | 'object[]'
  >;
}

export const PAGE_BUILDER_WIDGET_REGISTRY: Record<
  PageBuilderWidgetType,
  PageBuilderWidgetRegistryEntry
> = {
  'headline-ticker': {
    identifier: 'headline-ticker',
    displayName: 'Headline ticker',
    version: 1,
    compatibleVersions: [1],
    defaultSettings: { title: 'Breaking News', count: 8 },
    configurationSchema: { title: 'string', count: 'number' },
  },
  'featured-story': {
    identifier: 'featured-story',
    displayName: 'Lead story',
    version: 1,
    compatibleVersions: [1],
    defaultSettings: {},
    configurationSchema: {},
  },
  'latest-stories': {
    identifier: 'latest-stories',
    displayName: 'Latest stories',
    version: 1,
    compatibleVersions: [1],
    defaultSettings: { title: 'Latest News', categoryId: '', count: 8, imageRatio: '16:9', displayStyle: 'grid' },
    configurationSchema: { title: 'string', categoryId: 'string', count: 'number', imageRatio: 'string', displayStyle: 'string' },
  },
  'category-feed': {
    identifier: 'category-feed',
    displayName: 'Category sections',
    version: 1,
    compatibleVersions: [1],
    defaultSettings: {},
    configurationSchema: {},
  },
  'newsroom-note': {
    identifier: 'newsroom-note',
    displayName: 'Newsroom introduction',
    version: 1,
    compatibleVersions: [1],
    defaultSettings: { title: '' },
    configurationSchema: { title: 'string' },
  },
  'trending-news': {
    identifier: 'trending-news',
    displayName: 'Trending news',
    version: 1,
    compatibleVersions: [1],
    defaultSettings: { title: 'Trending News', count: 8, sort: 'newest' },
    configurationSchema: { title: 'string', count: 'number', sort: 'string' },
  },
  'image-banner': {
    identifier: 'image-banner',
    displayName: 'Image banner',
    version: 1,
    compatibleVersions: [1],
    defaultSettings: { title: '', imageUrl: '', linkUrl: '', altText: '' },
    configurationSchema: { title: 'string', imageUrl: 'string', linkUrl: 'string', altText: 'string' },
  },
  'social-links': {
    identifier: 'social-links',
    displayName: 'Social links',
    version: 1,
    compatibleVersions: [1],
    defaultSettings: { socialLinks: [] },
    configurationSchema: { socialLinks: 'object[]' },
  },
  'html-content': {
    identifier: 'html-content',
    displayName: 'Rich HTML content',
    version: 1,
    compatibleVersions: [1],
    defaultSettings: { title: '', content: '' },
    configurationSchema: { title: 'string', content: 'string' },
  },
};

export interface PageBuilderWidgetConfig {
  id: string;
  type: PageBuilderWidgetType;
  settings: Record<string, unknown>;
  version?: number;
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
  availableThemeIds?: HomepageThemeId[];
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
