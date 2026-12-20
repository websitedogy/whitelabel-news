"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { PageBuilderWidgetConfig, PageBuilderWidgetType } from "@/lib/homepage-layout";
export type {
  PageBuilderWidgetConfig,
  PageBuilderWidgetType,
  PageBuilderCanvasConfig,
  PageBuilderRowConfig,
} from "@/lib/homepage-layout";
export {
  PAGE_BUILDER_WIDGET_TYPES,
} from "@/lib/homepage-layout";
import type { TenantNewsStory } from "@/lib/tenant-news-stories";
import { NewsStoryImage } from "@/components/public-site/news-story-image";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import { RichArticleBody } from "@/components/public-site/rich-article-body";

export interface CategoryOption {
  id: string;
  name: string;
  parentName: string | null;
}

export interface PublicWidgetContext {
  newsStories: TenantNewsStory[];
  breakingStories: string[];
  featuredStory?: TenantNewsStory;
  categoryGroups: Array<
    [string, { category: string; slug?: string; stories: TenantNewsStory[] }]
  >;
}

export interface WidgetEditorProps {
  widget: PageBuilderWidgetConfig;
  categoryOptions: CategoryOption[];
  onChange: (settings: Record<string, unknown>) => void;
}

export interface WidgetRegistryEntry {
  identifier: PageBuilderWidgetType;
  displayName: string;
  category:
    | "News"
    | "Editorial"
    | "Categories"
    | "Media"
    | "Branding"
    | "Advertising"
    | "Navigation"
    | "Content";
  version: 1;
  compatibleVersions: readonly number[];
  defaultSettings: Record<string, unknown>;
  configurationSchema: Record<string, "string" | "number" | "boolean" | "string[]" | "object[]">;
  Editor: (props: WidgetEditorProps) => ReactNode;
  PublicRenderer: (
    widget: PageBuilderWidgetConfig,
    context: PublicWidgetContext,
  ) => ReactNode;
}

function TextSetting({
  value,
  label,
  onChange,
  placeholder,
}: {
  value: unknown;
  label: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="grid gap-1 text-[11px]">
      {label}
      <input
        value={String(value ?? "")}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 rounded border px-2 text-xs"
        placeholder={placeholder}
      />
    </label>
  );
}

function ToggleSetting({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

function isSettingsObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function ListSettingsEditor({
  widget,
  settingKey,
  fields,
  addLabel,
  onChange,
}: WidgetEditorProps & {
  settingKey: string;
  fields: Array<{ key: string; label: string; placeholder?: string }>;
  addLabel: string;
}) {
  const value = widget.settings[settingKey];
  const items = Array.isArray(value)
    ? value.filter(isSettingsObject)
    : [];
  function updateItem(index: number, key: string, value: string) {
    onChange({
      ...widget.settings,
      [settingKey]: items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [key]: value } : item,
      ),
    });
  }
  return (
    <div className="grid gap-3">
      {items.map((item, index) => (
        <div key={`${settingKey}-${index}`} className="grid gap-2 rounded border p-2">
          {fields.map((field) => (
            <TextSetting
              key={field.key}
              label={field.label}
              value={item[field.key]}
              placeholder={field.placeholder}
              onChange={(value) => updateItem(index, field.key, value)}
            />
          ))}
          <button
            type="button"
            className="text-left text-xs text-destructive"
            onClick={() =>
              onChange({
                ...widget.settings,
                [settingKey]: items.filter((_, itemIndex) => itemIndex !== index),
              })
            }
          >
            Remove item
          </button>
        </div>
      ))}
      <button
        type="button"
        className="rounded border px-2 py-1 text-xs"
        onClick={() =>
          onChange({
            ...widget.settings,
            [settingKey]: [
              ...items,
              Object.fromEntries(fields.map((field) => [field.key, ""])),
            ],
          })
        }
      >
        Add {addLabel}
      </button>
    </div>
  );
}

function ImageBannerEditor({ widget, onChange }: WidgetEditorProps) {
  const settings = widget.settings;
  return (
    <div className="grid gap-2">
      {[
        ["imageUrl", "Image URL"],
        ["altText", "Alt text"],
        ["title", "Banner title"],
        ["linkUrl", "Click link"],
      ].map(([key, label]) => (
        <label key={key} className="grid gap-1 text-[11px]">
          {label}
          <input
            value={String(settings[key] ?? "")}
            onChange={(event) => onChange({ ...settings, [key]: event.target.value })}
            className="h-8 rounded border px-2 text-xs"
            placeholder={key === "imageUrl" || key === "linkUrl" ? "https://..." : ""}
          />
        </label>
      ))}
    </div>
  );
}

function SocialLinksEditor({ widget, onChange }: WidgetEditorProps) {
  const links = Array.isArray(widget.settings.socialLinks)
    ? (widget.settings.socialLinks as Array<{ label: string; url: string }>)
    : [];
  return (
    <div className="grid gap-2">
      {(["Facebook", "X", "Instagram", "YouTube", "LinkedIn"] as const).map((platform) => {
        const link = links.find((item) => item.label === platform);
        return (
          <label key={platform} className="grid gap-1 text-[11px]">
            {platform} URL
            <input
              value={link?.url ?? ""}
              onChange={(event) =>
                onChange({
                  ...widget.settings,
                  socialLinks: [
                    ...links.filter((item) => item.label !== platform),
                    ...(event.target.value
                      ? [{ label: platform, url: event.target.value }]
                      : []),
                  ],
                })
              }
              className="h-8 rounded border px-2 text-xs"
              placeholder="https://..."
            />
          </label>
        );
      })}
    </div>
  );
}

function HtmlContentEditor({ widget, onChange }: WidgetEditorProps) {
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-[11px]">
        Section title
        <input
          value={String(widget.settings.title ?? "")}
          onChange={(event) =>
            onChange({ ...widget.settings, title: event.target.value })
          }
          className="h-8 rounded border px-2 text-xs"
        />
      </label>
      <div className="max-h-[260px] overflow-auto">
        <RichTextEditor
          content={String(widget.settings.content ?? "")}
          placeholder="Add rich widget content..."
          className="max-h-[260px]"
          onChange={(html) => onChange({ ...widget.settings, content: html })}
        />
      </div>
    </div>
  );
}

function TrendingNewsEditor({ widget, onChange }: WidgetEditorProps) {
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-[11px]">
        Widget title
        <input
          value={String(widget.settings.title ?? "Trending News")}
          onChange={(event) => onChange({ ...widget.settings, title: event.target.value })}
          className="h-8 rounded border px-2 text-xs"
        />
      </label>
      <label className="grid gap-1 text-[11px]">
        Story count
        <input
          type="number"
          min={1}
          max={20}
          value={Number(widget.settings.count ?? 8)}
          onChange={(event) =>
            onChange({
              ...widget.settings,
              count: Math.max(1, Math.min(20, Number(event.target.value))),
            })
          }
          className="h-8 rounded border px-2 text-xs"
        />
      </label>
      <label className="grid gap-1 text-[11px]">
        Sort
        <select
          value={String(widget.settings.sort ?? "newest")}
          onChange={(event) => onChange({ ...widget.settings, sort: event.target.value })}
          className="h-8 rounded border px-2 text-xs"
        >
          <option value="newest">Newest first</option>
          <option value="popular">Popular first</option>
        </select>
      </label>
    </div>
  );
}

function LatestStoriesEditor({
  widget,
  categoryOptions,
  onChange,
}: WidgetEditorProps) {
  return (
    <div className="grid gap-2">
      <TextSetting
        label="Widget title"
        value={widget.settings.title ?? "Latest News"}
        onChange={(title) => onChange({ ...widget.settings, title })}
      />
      <label className="grid gap-1 text-[11px]">
        Category
        <select
          value={String(widget.settings.categoryId ?? "")}
          onChange={(event) => onChange({ ...widget.settings, categoryId: event.target.value })}
          className="h-8 rounded border px-2 text-xs"
        >
          <option value="">All categories</option>
          {categoryOptions.map((category) => (
            <option key={category.id} value={category.id}>
              {category.parentName ? `${category.parentName} › ` : ""}{category.name}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-[11px]">
        Story count
        <input
          type="number"
          min={1}
          max={20}
          value={Number(widget.settings.count ?? 8)}
          onChange={(event) =>
            onChange({
              ...widget.settings,
              count: Math.max(1, Math.min(20, Number(event.target.value))),
            })
          }
          className="h-8 rounded border px-2 text-xs"
        />
      </label>
      <label className="grid gap-1 text-[11px]">
        Image ratio
        <select
          value={String(widget.settings.imageRatio ?? "16:9")}
          onChange={(event) => onChange({ ...widget.settings, imageRatio: event.target.value })}
          className="h-8 rounded border px-2 text-xs"
        >
          <option value="16:9">16:9</option>
          <option value="4:3">4:3</option>
          <option value="1:1">Square</option>
        </select>
      </label>
      <label className="grid gap-1 text-[11px]">
        Display style
        <select
          value={String(widget.settings.displayStyle ?? "grid")}
          onChange={(event) => onChange({ ...widget.settings, displayStyle: event.target.value })}
          className="h-8 rounded border px-2 text-xs"
        >
          <option value="grid">Grid</option>
          <option value="list">List</option>
          <option value="cards">Cards</option>
        </select>
      </label>
      <ToggleSetting
        checked={widget.settings.showImage !== false}
        label="Show featured image"
        onChange={(showImage) =>
          onChange({ ...widget.settings, showImage })
        }
      />
      <ToggleSetting
        checked={widget.settings.showAuthor === true}
        label="Show author"
        onChange={(showAuthor) =>
          onChange({ ...widget.settings, showAuthor })
        }
      />
      <ToggleSetting
        checked={widget.settings.showDate !== false}
        label="Show published date"
        onChange={(showDate) => onChange({ ...widget.settings, showDate })}
      />
      <ToggleSetting
        checked={widget.settings.showReadMore === true}
        label="Show read-more link"
        onChange={(showReadMore) =>
          onChange({ ...widget.settings, showReadMore })
        }
      />
    </div>
  );
}

function EditorialWidgetEditor({ widget, onChange }: WidgetEditorProps) {
  return (
    <div className="grid gap-2">
      <TextSetting
        label="Section title"
        value={widget.settings.title}
        onChange={(title) => onChange({ ...widget.settings, title })}
      />
      <label className="grid gap-1 text-[11px]">
        Article count
        <input
          type="number"
          min={1}
          max={20}
          value={Number(widget.settings.count ?? 4)}
          onChange={(event) =>
            onChange({
              ...widget.settings,
              count: Math.max(1, Math.min(20, Number(event.target.value))),
            })
          }
          className="h-8 rounded border px-2 text-xs"
        />
      </label>
      {widget.type !== "opinion" ? (
        <TextSetting
          label="Article tag"
          value={widget.settings.tag}
          placeholder={widget.type === "editor-picks" ? "editors-pick" : "exclusive"}
          onChange={(tag) => onChange({ ...widget.settings, tag })}
        />
      ) : null}
    </div>
  );
}

function CategoryWidgetEditor({ widget, onChange }: WidgetEditorProps) {
  return (
    <div className="grid gap-2">
      <TextSetting
        label="Section title"
        value={widget.settings.title}
        onChange={(title) => onChange({ ...widget.settings, title })}
      />
      <label className="grid gap-1 text-[11px]">
        {widget.type === "category-grid" ? "Category count" : "Stories per category"}
        <input
          type="number"
          min={1}
          max={20}
          value={Number(widget.settings.count ?? 4)}
          onChange={(event) =>
            onChange({
              ...widget.settings,
              count: Math.max(1, Math.min(20, Number(event.target.value))),
            })
          }
          className="h-8 rounded border px-2 text-xs"
        />
      </label>
    </div>
  );
}

function FeaturedStoryEditor({ widget, onChange }: WidgetEditorProps) {
  return (
    <TextSetting
      label="Section title"
      value={widget.settings.title ?? "Lead story"}
      onChange={(title) => onChange({ ...widget.settings, title })}
    />
  );
}

function NewsletterEditor({ widget, onChange }: WidgetEditorProps) {
  return (
    <div className="grid gap-2">
      {[
        ["title", "Title"],
        ["description", "Description"],
        ["buttonText", "Button text"],
        ["actionUrl", "Subscription form URL"],
      ].map(([key, label]) => (
        <TextSetting
          key={key}
          label={label}
          value={widget.settings[key]}
          onChange={(value) => onChange({ ...widget.settings, [key]: value })}
        />
      ))}
    </div>
  );
}

function TextBlockEditor({ widget, onChange }: WidgetEditorProps) {
  return (
    <div className="grid gap-2">
      <TextSetting
        label="Title"
        value={widget.settings.title}
        onChange={(title) => onChange({ ...widget.settings, title })}
      />
      <label className="grid gap-1 text-[11px]">
        Plain text
        <textarea
          value={String(widget.settings.content ?? "")}
          onChange={(event) =>
            onChange({ ...widget.settings, content: event.target.value })
          }
          rows={6}
          className="rounded border px-2 py-1 text-xs"
        />
      </label>
    </div>
  );
}

function SimpleTextEditor({ widget, onChange }: WidgetEditorProps) {
  return (
    <label className="grid gap-1 text-[11px]">
      Title
      <input
        value={String(widget.settings.title ?? "")}
        onChange={(event) => onChange({ ...widget.settings, title: event.target.value })}
        className="h-8 rounded border px-2 text-xs"
      />
    </label>
  );
}

function TickerEditor({ widget, onChange }: WidgetEditorProps) {
  return (
    <div className="grid gap-2">
      <TextSetting
        label="Ticker title"
        value={widget.settings.title}
        onChange={(title) => onChange({ ...widget.settings, title })}
      />
      <label className="grid gap-1 text-[11px]">
        Headline count
        <input
          type="number"
          min={1}
          max={20}
          value={Number(widget.settings.count ?? 8)}
          onChange={(event) =>
            onChange({
              ...widget.settings,
              count: Math.max(1, Math.min(20, Number(event.target.value))),
            })
          }
          className="h-8 rounded border px-2 text-xs"
        />
      </label>
    </div>
  );
}

function LogoEditor({ widget, onChange }: WidgetEditorProps) {
  return (
    <div className="grid gap-2">
      {[
        ["imageUrl", "Logo image URL"],
        ["altText", "Alt text"],
        ["linkUrl", "Click-through URL"],
      ].map(([key, label]) => (
        <TextSetting
          key={key}
          label={label}
          value={widget.settings[key]}
          onChange={(value) => onChange({ ...widget.settings, [key]: value })}
        />
      ))}
    </div>
  );
}

function storiesForEditorialWidget(
  widget: PageBuilderWidgetConfig,
  context: PublicWidgetContext,
): TenantNewsStory[] {
  const tag = String(widget.settings.tag ?? "").trim().toLowerCase();
  return context.newsStories.filter((story) => {
    const tags = (story.tags ?? []).map((value) => value.toLowerCase());
    if (widget.type === "opinion") {
      return story.postType?.toUpperCase() === "OPINION" || tags.includes("opinion");
    }
    if (widget.type === "exclusive-news") {
      return (
        story.postType?.toUpperCase() === "EXCLUSIVE" ||
        tags.includes(tag || "exclusive")
      );
    }
    return tags.includes(tag || "editors-pick");
  });
}

function EditorialStoriesRenderer({
  widget,
  context,
}: {
  widget: PageBuilderWidgetConfig;
  context: PublicWidgetContext;
}) {
  const title = String(widget.settings.title ?? "Stories");
  const count = Math.max(1, Math.min(20, Number(widget.settings.count ?? 4)));
  const stories =
    widget.type === "opinion" ||
    widget.type === "editor-picks" ||
    widget.type === "exclusive-news"
      ? storiesForEditorialWidget(widget, context)
      : [];
  return (
    <section className={`tenant-widget tenant-widget-editorial tenant-widget-editorial--${widget.type}`}>
      <h2>{title}</h2>
      <div>
        {stories.slice(0, count).map((story) => (
          <article key={story.href}>
            <Link href={story.href}>{story.title}</Link>
            {story.summary ? <p>{story.summary}</p> : null}
          </article>
        ))}
      </div>
    </section>
  );
}

function renderAd(widget: PageBuilderWidgetConfig, className: string) {
  const imageUrl = String(widget.settings.imageUrl ?? "");
  if (!imageUrl) return null;
  const ad = (
    <div className={`tenant-widget tenant-widget-ad ${className}`}>
      <span className="tenant-widget-ad-label">
        {String(widget.settings.title ?? "Sponsored")}
      </span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageUrl}
        alt={String(widget.settings.altText ?? "")}
      />
    </div>
  );
  const linkUrl = String(widget.settings.linkUrl ?? "");
  return linkUrl ? (
    <Link href={linkUrl} rel="sponsored" className="tenant-widget-ad-link">
      {ad}
    </Link>
  ) : (
    ad
  );
}

export const WIDGET_REGISTRY: Record<PageBuilderWidgetType, WidgetRegistryEntry> =
  {
    "headline-ticker": {
      identifier: "headline-ticker",
      displayName: "Breaking ticker",
      category: "Navigation",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Breaking News", count: 8 },
      configurationSchema: { title: "string", count: "number" },
      Editor: TickerEditor,
      PublicRenderer: (widget, context) => (
        <div className="tenant-widget tenant-widget-ticker">
          <strong>{String(widget.settings.title ?? "Breaking News")}</strong>
          {context.breakingStories.slice(0, Number(widget.settings.count ?? 8)).join(" • ")}
        </div>
      ),
    },
    "featured-story": {
      identifier: "featured-story",
      displayName: "Featured story",
      category: "News",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Lead story" },
      configurationSchema: { title: "string" },
      Editor: FeaturedStoryEditor,
      PublicRenderer: (widget, context) => {
        const story = context.featuredStory;
        if (!story) return null;
        return (
          <section className="tenant-widget tenant-widget-featured-wrapper">
            {widget.settings.title ? <h2>{String(widget.settings.title)}</h2> : null}
            <article className="tenant-widget-featured">
              {story.image ? <NewsStoryImage src={story.image} className="tenant-widget-featured-image" /> : null}
              <span>{story.category}</span>
              <Link href={story.href}><h2>{story.title}</h2></Link>
            </article>
          </section>
        );
      },
    },
    "latest-stories": {
      identifier: "latest-stories",
      displayName: "Latest news",
      category: "News",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: {
        title: "Latest News",
        categoryId: "",
        count: 8,
        imageRatio: "16:9",
        displayStyle: "grid",
        showImage: true,
        showAuthor: false,
        showDate: true,
        showReadMore: false,
      },
      configurationSchema: {
        title: "string",
        categoryId: "string",
        count: "number",
        imageRatio: "string",
        displayStyle: "string",
        showImage: "boolean",
        showAuthor: "boolean",
        showDate: "boolean",
        showReadMore: "boolean",
      },
      Editor: LatestStoriesEditor,
      PublicRenderer: (widget, context) => {
        const title = String(widget.settings.title ?? "Latest News");
        const count = Math.max(1, Math.min(20, Number(widget.settings.count ?? 8)));
        const categoryId = String(widget.settings.categoryId ?? "");
        const showImage = widget.settings.showImage !== false;
        const showAuthor = widget.settings.showAuthor === true;
        const showDate = widget.settings.showDate !== false;
        const showReadMore = widget.settings.showReadMore === true;
        const ratio = widget.settings.imageRatio === "4:3" ? "tenant-ratio-4-3" : widget.settings.imageRatio === "1:1" ? "tenant-ratio-square" : "tenant-ratio-16-9";
        const stories = categoryId
          ? context.newsStories.filter((story) => story.categoryId === categoryId || story.categoryIds.includes(categoryId))
          : context.newsStories;
        const style =
          widget.settings.displayStyle === "cards" ||
          widget.settings.displayStyle === "list"
            ? widget.settings.displayStyle
            : "grid";
        return (
          <section className={`tenant-widget tenant-widget-grid tenant-widget-grid--${style}`}>
            <h2>{title}</h2>
            <div>
              {stories.slice(0, count).map((story) => (
                <article key={story.href}>
                  {showImage && story.image ? <NewsStoryImage src={story.image} className={`tenant-widget-grid-image ${ratio}`} /> : null}
                  <div className="tenant-widget-story-copy">
                    <Link href={story.href}>{story.title}</Link>
                    {showAuthor && story.authorName ? <span>{story.authorName}</span> : null}
                    {showDate ? <time>{story.date}</time> : null}
                    {showReadMore ? <Link className="tenant-widget-read-more" href={story.href}>Read more</Link> : null}
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      },
    },
    "category-feed": {
      identifier: "category-feed",
      displayName: "Category feed",
      category: "Categories",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Sections", count: 4 },
      configurationSchema: { title: "string", count: "number" },
      Editor: CategoryWidgetEditor,
      PublicRenderer: (widget, context) => (
        <section className="tenant-widget tenant-widget-categories">
          <h2>{String(widget.settings.title ?? "Sections")}</h2>
          {context.categoryGroups.map(([categoryId, group]) => (
            <div key={categoryId}>
              <h2>{group.category}</h2>
              {group.stories.slice(0, Number(widget.settings.count ?? 4)).map((story) => (
                <Link key={story.href} href={story.href}>{story.title}</Link>
              ))}
            </div>
          ))}
        </section>
      ),
    },
    "newsroom-note": {
      identifier: "newsroom-note",
      displayName: "Newsroom introduction",
      category: "Branding",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "" },
      configurationSchema: { title: "string" },
      Editor: SimpleTextEditor,
      PublicRenderer: (widget) => (
        <section className="tenant-widget">
          <h2>{String(widget.settings.title ?? "")}</h2>
        </section>
      ),
    },
    "trending-news": {
      identifier: "trending-news",
      displayName: "Trending news",
      category: "News",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Trending News", count: 8, sort: "newest" },
      configurationSchema: { title: "string", count: "number", sort: "string" },
      Editor: TrendingNewsEditor,
      PublicRenderer: (widget, context) => {
        const count = Math.max(1, Math.min(20, Number(widget.settings.count ?? 8)));
        const stories = widget.settings.sort === "popular" ? [...context.newsStories].reverse() : context.newsStories;
        return (
          <aside className="tenant-widget tenant-widget-trending">
            <h2>{String(widget.settings.title ?? "Trending News")}</h2>
            <ol>
              {stories.slice(0, count).map((story) => (
                <li key={story.href}><Link href={story.href}>{story.title}</Link></li>
              ))}
            </ol>
          </aside>
        );
      },
    },
    "image-banner": {
      identifier: "image-banner",
      displayName: "Image banner",
      category: "Advertising",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "", imageUrl: "", linkUrl: "", altText: "" },
      configurationSchema: { title: "string", imageUrl: "string", linkUrl: "string", altText: "string" },
      Editor: ImageBannerEditor,
      PublicRenderer: (widget) => {
        const imageUrl = String(widget.settings.imageUrl ?? "");
        if (!imageUrl) return null;
        const banner = (
          <div className="tenant-widget tenant-widget-banner">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl} alt={String(widget.settings.altText ?? widget.settings.title ?? "")} />
            {widget.settings.title ? <h2>{String(widget.settings.title)}</h2> : null}
          </div>
        );
        const linkUrl = String(widget.settings.linkUrl ?? "");
        return linkUrl ? <Link href={linkUrl} className="tenant-widget-banner-link">{banner}</Link> : banner;
      },
    },
    "social-links": {
      identifier: "social-links",
      displayName: "Social links",
      category: "Branding",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { socialLinks: [] },
      configurationSchema: { socialLinks: "object[]" },
      Editor: SocialLinksEditor,
      PublicRenderer: (widget) => (
        <div className="tenant-widget tenant-widget-social">
          {(Array.isArray(widget.settings.socialLinks) ? widget.settings.socialLinks : []).map((link) => {
            if (typeof link !== "object" || link === null) return null;
            const item = link as { label: string; url: string };
            return <Link key={`${item.label}-${item.url}`} href={item.url} target="_blank" rel="noopener noreferrer" aria-label={item.label}>{item.label}</Link>;
          })}
        </div>
      ),
    },
    "html-content": {
      identifier: "html-content",
      displayName: "Rich text",
      category: "Content",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "", content: "" },
      configurationSchema: { title: "string", content: "string" },
      Editor: HtmlContentEditor,
      PublicRenderer: (widget) => (
        <div className="tenant-widget tenant-widget-html">
          {widget.settings.title ? <h2>{String(widget.settings.title)}</h2> : null}
          <RichArticleBody content={String(widget.settings.content ?? "")} />
        </div>
      ),
    },
    opinion: {
      identifier: "opinion",
      displayName: "Opinion",
      category: "Editorial",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Opinion", count: 4 },
      configurationSchema: { title: "string", count: "number" },
      Editor: EditorialWidgetEditor,
      PublicRenderer: (widget, context) => (
        <EditorialStoriesRenderer widget={widget} context={context} />
      ),
    },
    "editor-picks": {
      identifier: "editor-picks",
      displayName: "Editor picks",
      category: "Editorial",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Editor Picks", count: 4, tag: "editors-pick" },
      configurationSchema: { title: "string", count: "number", tag: "string" },
      Editor: EditorialWidgetEditor,
      PublicRenderer: (widget, context) => (
        <EditorialStoriesRenderer widget={widget} context={context} />
      ),
    },
    "exclusive-news": {
      identifier: "exclusive-news",
      displayName: "Exclusive news",
      category: "Editorial",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Exclusive", count: 4, tag: "exclusive" },
      configurationSchema: { title: "string", count: "number", tag: "string" },
      Editor: EditorialWidgetEditor,
      PublicRenderer: (widget, context) => (
        <EditorialStoriesRenderer widget={widget} context={context} />
      ),
    },
    "category-grid": {
      identifier: "category-grid",
      displayName: "Category grid",
      category: "Categories",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Browse sections", count: 12 },
      configurationSchema: { title: "string", count: "number" },
      Editor: CategoryWidgetEditor,
      PublicRenderer: (widget, context) => (
        <section className="tenant-widget tenant-widget-category-grid">
          <h2>{String(widget.settings.title ?? "Browse sections")}</h2>
          <div>
            {context.categoryGroups
              .slice(0, Number(widget.settings.count ?? 12))
              .map(([categoryId, group]) => {
                const slug =
                  group.slug ?? group.stories[0]?.categorySlug ?? categoryId;
                return (
                  <Link
                    key={categoryId}
                    href={`/?category=${encodeURIComponent(slug)}#latest`}
                  >
                    {group.category}
                  </Link>
                );
              })}
          </div>
        </section>
      ),
    },
    "image-gallery": {
      identifier: "image-gallery",
      displayName: "Image gallery",
      category: "Media",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Gallery", items: [] },
      configurationSchema: { title: "string", items: "object[]" },
      Editor: (props) => (
        <div className="grid gap-2">
          <TextSetting
            label="Gallery title"
            value={props.widget.settings.title}
            onChange={(title) =>
              props.onChange({ ...props.widget.settings, title })
            }
          />
          <ListSettingsEditor
            {...props}
            settingKey="items"
            addLabel="image"
            fields={[
              { key: "imageUrl", label: "Image URL" },
              { key: "altText", label: "Alt text" },
              { key: "title", label: "Caption" },
            ]}
          />
        </div>
      ),
      PublicRenderer: (widget) => {
        const items = Array.isArray(widget.settings.items)
          ? widget.settings.items.filter(isSettingsObject)
          : [];
        return (
          <section className="tenant-widget tenant-widget-image-gallery">
            {widget.settings.title ? <h2>{String(widget.settings.title)}</h2> : null}
            <div>
              {items.map((item, index) =>
                item.imageUrl ? (
                  <figure key={`${String(item.imageUrl)}-${index}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={String(item.imageUrl)}
                      alt={String(item.altText ?? "")}
                    />
                    {item.title ? <figcaption>{String(item.title)}</figcaption> : null}
                  </figure>
                ) : null,
              )}
            </div>
          </section>
        );
      },
    },
    "video-gallery": {
      identifier: "video-gallery",
      displayName: "Video gallery",
      category: "Media",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Videos", items: [] },
      configurationSchema: { title: "string", items: "object[]" },
      Editor: (props) => (
        <div className="grid gap-2">
          <TextSetting
            label="Gallery title"
            value={props.widget.settings.title}
            onChange={(title) =>
              props.onChange({ ...props.widget.settings, title })
            }
          />
          <ListSettingsEditor
            {...props}
            settingKey="items"
            addLabel="video"
            fields={[
              { key: "videoUrl", label: "Video file URL" },
              { key: "posterUrl", label: "Poster image URL" },
              { key: "title", label: "Caption" },
            ]}
          />
        </div>
      ),
      PublicRenderer: (widget) => {
        const items = Array.isArray(widget.settings.items)
          ? widget.settings.items.filter(isSettingsObject)
          : [];
        return (
          <section className="tenant-widget tenant-widget-video-gallery">
            {widget.settings.title ? <h2>{String(widget.settings.title)}</h2> : null}
            <div>
              {items.map((item, index) =>
                item.videoUrl ? (
                  <figure key={`${String(item.videoUrl)}-${index}`}>
                    <video
                      controls
                      preload="metadata"
                      poster={String(item.posterUrl ?? "")}
                    >
                      <source src={String(item.videoUrl)} />
                    </video>
                    {item.title ? <figcaption>{String(item.title)}</figcaption> : null}
                  </figure>
                ) : null,
              )}
            </div>
          </section>
        );
      },
    },
    logo: {
      identifier: "logo",
      displayName: "Logo",
      category: "Branding",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { imageUrl: "", altText: "", linkUrl: "/" },
      configurationSchema: {
        imageUrl: "string",
        altText: "string",
        linkUrl: "string",
      },
      Editor: LogoEditor,
      PublicRenderer: (widget) => {
        const imageUrl = String(widget.settings.imageUrl ?? "");
        if (!imageUrl) return null;
        const logo = (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="tenant-widget-logo-image"
            src={imageUrl}
            alt={String(widget.settings.altText ?? "")}
          />
        );
        return (
          <div className="tenant-widget tenant-widget-logo">
            <Link href={String(widget.settings.linkUrl ?? "/")}>{logo}</Link>
          </div>
        );
      },
    },
    newsletter: {
      identifier: "newsletter",
      displayName: "Newsletter",
      category: "Branding",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: {
        title: "Stay informed",
        description: "",
        buttonText: "Subscribe",
        actionUrl: "",
      },
      configurationSchema: {
        title: "string",
        description: "string",
        buttonText: "string",
        actionUrl: "string",
      },
      Editor: NewsletterEditor,
      PublicRenderer: (widget) => (
        <section className="tenant-widget tenant-widget-newsletter">
          <h2>{String(widget.settings.title ?? "Stay informed")}</h2>
          {widget.settings.description ? (
            <p>{String(widget.settings.description)}</p>
          ) : null}
          {widget.settings.actionUrl ? (
            <form action={String(widget.settings.actionUrl)} method="post">
              <label>
                <span className="sr-only">Email address</span>
                <input
                  type="email"
                  name="email"
                  required
                  placeholder="Your email address"
                />
              </label>
              <button type="submit">
                {String(widget.settings.buttonText ?? "Subscribe")}
              </button>
            </form>
          ) : (
            <p className="tenant-widget-newsletter-help">
              Configure a subscription form URL to enable signups.
            </p>
          )}
        </section>
      ),
    },
    "banner-ad": {
      identifier: "banner-ad",
      displayName: "Banner ad",
      category: "Advertising",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: {
        title: "Advertisement",
        imageUrl: "",
        altText: "",
        linkUrl: "",
      },
      configurationSchema: {
        title: "string",
        imageUrl: "string",
        altText: "string",
        linkUrl: "string",
      },
      Editor: ImageBannerEditor,
      PublicRenderer: (widget) => renderAd(widget, "tenant-widget-banner-ad"),
    },
    "in-feed-ad": {
      identifier: "in-feed-ad",
      displayName: "In-feed ad",
      category: "Advertising",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: {
        title: "Sponsored",
        imageUrl: "",
        altText: "",
        linkUrl: "",
      },
      configurationSchema: {
        title: "string",
        imageUrl: "string",
        altText: "string",
        linkUrl: "string",
      },
      Editor: ImageBannerEditor,
      PublicRenderer: (widget) => renderAd(widget, "tenant-widget-in-feed-ad"),
    },
    menu: {
      identifier: "menu",
      displayName: "Menu",
      category: "Navigation",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { menuItems: [] },
      configurationSchema: { menuItems: "object[]" },
      Editor: (props) => (
        <ListSettingsEditor
          {...props}
          settingKey="menuItems"
          addLabel="menu link"
          fields={[
            { key: "label", label: "Link label" },
            { key: "href", label: "Link URL" },
          ]}
        />
      ),
      PublicRenderer: (widget) => {
        const items = Array.isArray(widget.settings.menuItems)
          ? widget.settings.menuItems.filter(isSettingsObject)
          : [];
        return (
          <nav className="tenant-widget tenant-widget-menu" aria-label="Page menu">
            {items.map((item, index) =>
              item.label && item.href ? (
                <Link
                  key={`${String(item.href)}-${index}`}
                  href={String(item.href)}
                >
                  {String(item.label)}
                </Link>
              ) : null,
            )}
          </nav>
        );
      },
    },
    breadcrumbs: {
      identifier: "breadcrumbs",
      displayName: "Breadcrumbs",
      category: "Navigation",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { breadcrumbs: [] },
      configurationSchema: { breadcrumbs: "object[]" },
      Editor: (props) => (
        <ListSettingsEditor
          {...props}
          settingKey="breadcrumbs"
          addLabel="breadcrumb"
          fields={[
            { key: "label", label: "Label" },
            { key: "href", label: "Link URL (leave blank for current page)" },
          ]}
        />
      ),
      PublicRenderer: (widget) => {
        const items = Array.isArray(widget.settings.breadcrumbs)
          ? widget.settings.breadcrumbs.filter(isSettingsObject)
          : [];
        return (
          <nav
            className="tenant-widget tenant-widget-breadcrumbs"
            aria-label="Breadcrumb"
          >
            {items.map((item, index) => (
              <span key={`${String(item.label)}-${index}`}>
                {index > 0 ? <span aria-hidden="true"> / </span> : null}
                {item.href ? (
                  <Link href={String(item.href)}>{String(item.label)}</Link>
                ) : (
                  <span aria-current="page">{String(item.label)}</span>
                )}
              </span>
            ))}
          </nav>
        );
      },
    },
    "text-block": {
      identifier: "text-block",
      displayName: "Text block",
      category: "Content",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "", content: "" },
      configurationSchema: { title: "string", content: "string" },
      Editor: TextBlockEditor,
      PublicRenderer: (widget) => (
        <section className="tenant-widget tenant-widget-text-block">
          {widget.settings.title ? <h2>{String(widget.settings.title)}</h2> : null}
          <p>{String(widget.settings.content ?? "")}</p>
        </section>
      ),
    },
  };

export function getWidgetRegistryEntry(type: PageBuilderWidgetType) {
  return WIDGET_REGISTRY[type] ?? null;
}

