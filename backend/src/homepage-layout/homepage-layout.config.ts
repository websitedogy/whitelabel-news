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
  'opinion',
  'editor-picks',
  'exclusive-news',
  'category-grid',
  'image-gallery',
  'video-gallery',
  'logo',
  'newsletter',
  'banner-ad',
  'in-feed-ad',
  'menu',
  'breadcrumbs',
  'text-block',
] as const;

export type PageBuilderWidgetType =
  (typeof PAGE_BUILDER_WIDGET_TYPES)[number];

export type PageBuilderWidgetCategory =
  | 'News'
  | 'Editorial'
  | 'Categories'
  | 'Media'
  | 'Branding'
  | 'Advertising'
  | 'Navigation'
  | 'Content';

export interface PageBuilderWidgetRegistryEntry {
  identifier: PageBuilderWidgetType;
  displayName: string;
  category: PageBuilderWidgetCategory;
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
    identifier: 'headline-ticker', displayName: 'Breaking ticker', category: 'Navigation',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: 'Breaking News', count: 8 },
    configurationSchema: { title: 'string', count: 'number' },
  },
  'featured-story': {
    identifier: 'featured-story', displayName: 'Featured story', category: 'News',
    version: 1, compatibleVersions: [1], defaultSettings: {},
    configurationSchema: {},
  },
  'latest-stories': {
    identifier: 'latest-stories', displayName: 'Latest news', category: 'News',
    version: 1, compatibleVersions: [1],
    defaultSettings: {
      title: 'Latest News', categoryId: '', count: 8, imageRatio: '16:9',
      displayStyle: 'grid', showImage: true, showAuthor: false,
      showDate: true, showReadMore: false,
    },
    configurationSchema: {
      title: 'string', categoryId: 'string', count: 'number',
      imageRatio: 'string', displayStyle: 'string', showImage: 'boolean',
      showAuthor: 'boolean', showDate: 'boolean', showReadMore: 'boolean',
    },
  },
  'category-feed': {
    identifier: 'category-feed', displayName: 'Category feed', category: 'Categories',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: 'Sections', count: 4 },
    configurationSchema: { title: 'string', count: 'number' },
  },
  'newsroom-note': {
    identifier: 'newsroom-note', displayName: 'Newsroom introduction', category: 'Branding',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: '' }, configurationSchema: { title: 'string' },
  },
  'trending-news': {
    identifier: 'trending-news', displayName: 'Trending news', category: 'News',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: 'Trending News', count: 8, sort: 'newest' },
    configurationSchema: { title: 'string', count: 'number', sort: 'string' },
  },
  'image-banner': {
    identifier: 'image-banner', displayName: 'Image banner', category: 'Advertising',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: '', imageUrl: '', linkUrl: '', altText: '' },
    configurationSchema: { title: 'string', imageUrl: 'string', linkUrl: 'string', altText: 'string' },
  },
  'social-links': {
    identifier: 'social-links', displayName: 'Social links', category: 'Branding',
    version: 1, compatibleVersions: [1],
    defaultSettings: { socialLinks: [] }, configurationSchema: { socialLinks: 'object[]' },
  },
  'html-content': {
    identifier: 'html-content', displayName: 'Rich text', category: 'Content',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: '', content: '' },
    configurationSchema: { title: 'string', content: 'string' },
  },
  opinion: {
    identifier: 'opinion', displayName: 'Opinion', category: 'Editorial',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: 'Opinion', count: 4 },
    configurationSchema: { title: 'string', count: 'number' },
  },
  'editor-picks': {
    identifier: 'editor-picks', displayName: 'Editor picks', category: 'Editorial',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: 'Editor Picks', count: 4, tag: 'editors-pick' },
    configurationSchema: { title: 'string', count: 'number', tag: 'string' },
  },
  'exclusive-news': {
    identifier: 'exclusive-news', displayName: 'Exclusive news', category: 'Editorial',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: 'Exclusive', count: 4, tag: 'exclusive' },
    configurationSchema: { title: 'string', count: 'number', tag: 'string' },
  },
  'category-grid': {
    identifier: 'category-grid', displayName: 'Category grid', category: 'Categories',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: 'Browse sections', count: 12 },
    configurationSchema: { title: 'string', count: 'number' },
  },
  'image-gallery': {
    identifier: 'image-gallery', displayName: 'Image gallery', category: 'Media',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: 'Gallery', items: [] },
    configurationSchema: { title: 'string', items: 'object[]' },
  },
  'video-gallery': {
    identifier: 'video-gallery', displayName: 'Video gallery', category: 'Media',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: 'Videos', items: [] },
    configurationSchema: { title: 'string', items: 'object[]' },
  },
  logo: {
    identifier: 'logo', displayName: 'Logo', category: 'Branding',
    version: 1, compatibleVersions: [1],
    defaultSettings: { imageUrl: '', altText: '', linkUrl: '/' },
    configurationSchema: { imageUrl: 'string', altText: 'string', linkUrl: 'string' },
  },
  newsletter: {
    identifier: 'newsletter', displayName: 'Newsletter signup', category: 'Branding',
    version: 1, compatibleVersions: [1],
    defaultSettings: {
      title: 'Stay informed', description: '', buttonText: 'Subscribe',
      actionUrl: '',
    },
    configurationSchema: {
      title: 'string', description: 'string', buttonText: 'string',
      actionUrl: 'string',
    },
  },
  'banner-ad': {
    identifier: 'banner-ad', displayName: 'Banner ad', category: 'Advertising',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: 'Advertisement', imageUrl: '', altText: '', linkUrl: '' },
    configurationSchema: { title: 'string', imageUrl: 'string', altText: 'string', linkUrl: 'string' },
  },
  'in-feed-ad': {
    identifier: 'in-feed-ad', displayName: 'In-feed ad', category: 'Advertising',
    version: 1, compatibleVersions: [1],
    defaultSettings: { title: 'Sponsored', imageUrl: '', altText: '', linkUrl: '' },
    configurationSchema: { title: 'string', imageUrl: 'string', altText: 'string', linkUrl: 'string' },
  },
  menu: {
    identifier: 'menu', displayName: 'Menu', category: 'Navigation',
    version: 1, compatibleVersions: [1],
    defaultSettings: { menuItems: [] }, configurationSchema: { menuItems: 'object[]' },
  },
  breadcrumbs: {
    identifier: 'breadcrumbs', displayName: 'Breadcrumbs', category: 'Navigation',
    version: 1, compatibleVersions: [1],
    defaultSettings: { breadcrumbs: [] }, configurationSchema: { breadcrumbs: 'object[]' },
  },
  'text-block': {
    identifier: 'text-block', displayName: 'Text block', category: 'Content',
    version: 1, compatibleVersions: [1],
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
