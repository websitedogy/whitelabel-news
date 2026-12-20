export const HOMEPAGE_THEMES = [
  {
    id: "modern",
    name: "Modern Newsroom",
    description: "Bold red accents with a clean, contemporary look.",
    swatch: "#b91c1c",
  },
  {
    id: "classic",
    name: "Classic Press",
    description: "Navy accents and crisp editorial dividers.",
    swatch: "#1d4ed8",
  },
  {
    id: "magazine",
    name: "Magazine",
    description: "Warm amber accents and expressive story cards.",
    swatch: "#c2410c",
  },
] as const;

export type HomepageThemeId = (typeof HOMEPAGE_THEMES)[number]["id"];

export interface NewsThemeTemplate {
  id: string;
  name: string;
  description: string;
  category: "General" | "Digital" | "Broadcast" | "Premium";
  header: "compact" | "centered" | "magazine";
  footer: "standard" | "editorial" | "minimal";
  articleTemplate: "classic" | "immersive" | "compact";
  categoryTemplate: "grid" | "list" | "editorial";
  swatches: {
    accent: string;
    surface: string;
    text: string;
  };
  fonts: {
    heading: string;
    body: string;
  };
  breakpoints: {
    mobile: number;
    tablet: number;
    desktop: number;
  };
}

export const NEWS_THEME_TEMPLATES: NewsThemeTemplate[] = [
  {
    id: "modern",
    name: "Modern Newsroom",
    description: "Fast, bold digital news with strong lead-story hierarchy.",
    category: "Digital",
    header: "compact",
    footer: "standard",
    articleTemplate: "immersive",
    categoryTemplate: "grid",
    swatches: { accent: "#b91c1c", surface: "#ffffff", text: "#172033" },
    fonts: { heading: "Noto Sans Telugu", body: "Noto Sans Telugu" },
    breakpoints: { mobile: 620, tablet: 800, desktop: 1220 },
  },
  {
    id: "classic",
    name: "Classic Press",
    description: "Traditional newspaper layout with navy editorial accents.",
    category: "General",
    header: "centered",
    footer: "editorial",
    articleTemplate: "classic",
    categoryTemplate: "list",
    swatches: { accent: "#1d4ed8", surface: "#fffaf0", text: "#1e293b" },
    fonts: { heading: "Georgia", body: "Arial" },
    breakpoints: { mobile: 620, tablet: 800, desktop: 1220 },
  },
  {
    id: "magazine",
    name: "Magazine",
    description: "Visual feature-led design for culture and long-form news.",
    category: "Premium",
    header: "magazine",
    footer: "minimal",
    articleTemplate: "immersive",
    categoryTemplate: "editorial",
    swatches: { accent: "#c2410c", surface: "#fffaf7", text: "#292524" },
    fonts: { heading: "Georgia", body: "Georgia" },
    breakpoints: { mobile: 620, tablet: 800, desktop: 1220 },
  },
];

export const HOMEPAGE_LOCALES = [
  { id: "te-IN", name: "తెలుగు" },
  { id: "en-US", name: "English" },
] as const;

export type HomepageLocale = (typeof HOMEPAGE_LOCALES)[number]["id"];

export const HOMEPAGE_WIDGETS = [
  {
    type: "headline-ticker",
    name: "Latest headline ticker",
    description:
      "A compact news update bar featuring your newest published story.",
  },
  {
    type: "featured-story",
    name: "Lead story",
    description: "Large feature for the newest published article.",
  },
  {
    type: "latest-stories",
    name: "Latest stories",
    description: "A responsive grid of recent published articles.",
  },
  {
    type: "category-feed",
    name: "Category sections",
    description: "Published stories grouped under their categories.",
  },
  {
    type: "newsroom-note",
    name: "Newsroom introduction",
    description: "A branded section with your portal and organization name.",
  },
] as const;

export type HomepageWidgetType = (typeof HOMEPAGE_WIDGETS)[number]["type"];

export const PAGE_BUILDER_WIDGET_TYPES = [
  "headline-ticker",
  "featured-story",
  "latest-stories",
  "category-feed",
  "newsroom-note",
  "trending-news",
  "image-banner",
  "social-links",
  "html-content",
  "opinion",
  "editor-picks",
  "exclusive-news",
  "category-grid",
  "image-gallery",
  "video-gallery",
  "logo",
  "newsletter",
  "banner-ad",
  "in-feed-ad",
  "menu",
  "breadcrumbs",
  "text-block",
] as const;

export type PageBuilderWidgetType =
  (typeof PAGE_BUILDER_WIDGET_TYPES)[number];

export interface PageBuilderWidgetConfig {
  id: string;
  type: PageBuilderWidgetType;
  settings: PageBuilderWidgetSettings;
  version?: number;
}

export interface SocialLinkSetting {
  label: string;
  url: string;
}

export interface PageBuilderWidgetSettings {
  title?: string;
  label?: string;
  imageUrl?: string;
  linkUrl?: string;
  altText?: string;
  content?: string;
  count?: number;
  sort?: "newest" | "popular";
  categoryId?: string;
  imageRatio?: "16:9" | "4:3" | "1:1";
  displayStyle?: "grid" | "cards" | "list";
  showImage?: boolean;
  showAuthor?: boolean;
  showDate?: boolean;
  showReadMore?: boolean;
  description?: string;
  buttonText?: string;
  actionUrl?: string;
  items?: Array<Record<string, string>>;
  menuItems?: Array<{ label: string; href: string }>;
  breadcrumbs?: Array<{ label: string; href: string }>;
  tags?: string[];
  socialLinks?: SocialLinkSetting[];
  [key: string]: unknown;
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
  updatedAt?: string | null;
}

export const DEFAULT_HOMEPAGE_LAYOUT: HomepageLayoutConfig = {
  themeId: "modern",
  locale: "te-IN",
  breakingStories: [],
  canvas: { rows: [], customCss: "" },
  publishedCanvas: { rows: [], customCss: "" },
  widgets: [
    { type: "headline-ticker", enabled: true },
    { type: "featured-story", enabled: true },
    { type: "latest-stories", enabled: true },
    { type: "category-feed", enabled: false },
    { type: "newsroom-note", enabled: false },
  ],
};
