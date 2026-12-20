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
  categoryGroups: Array<[string, { category: string; stories: TenantNewsStory[] }]>;
}

export interface WidgetEditorProps {
  widget: PageBuilderWidgetConfig;
  categoryOptions: CategoryOption[];
  onChange: (settings: Record<string, unknown>) => void;
}

export interface WidgetRegistryEntry {
  identifier: PageBuilderWidgetType;
  displayName: string;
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
      <label className="grid gap-1 text-[11px]">
        Widget title
        <input
          value={String(widget.settings.title ?? "Latest News")}
          onChange={(event) => onChange({ ...widget.settings, title: event.target.value })}
          className="h-8 rounded border px-2 text-xs"
        />
      </label>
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
          <option value="cards">Cards</option>
        </select>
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

export const WIDGET_REGISTRY: Record<PageBuilderWidgetType, WidgetRegistryEntry> =
  {
    "headline-ticker": {
      identifier: "headline-ticker",
      displayName: "Headline ticker",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Breaking News", count: 8 },
      configurationSchema: { title: "string", count: "number" },
      Editor: SimpleTextEditor,
      PublicRenderer: (widget, context) => (
        <div className="tenant-widget tenant-widget-ticker">
          {context.breakingStories.slice(0, Number(widget.settings.count ?? 8)).join(" • ")}
        </div>
      ),
    },
    "featured-story": {
      identifier: "featured-story",
      displayName: "Lead story",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: {},
      configurationSchema: {},
      Editor: SimpleTextEditor,
      PublicRenderer: (_widget, context) => {
        const story = context.featuredStory;
        if (!story) return null;
        return (
          <article className="tenant-widget tenant-widget-featured">
            {story.image ? <NewsStoryImage src={story.image} className="tenant-widget-featured-image" /> : null}
            <span>{story.category}</span>
            <Link href={story.href}><h2>{story.title}</h2></Link>
          </article>
        );
      },
    },
    "latest-stories": {
      identifier: "latest-stories",
      displayName: "Latest stories",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: { title: "Latest News", categoryId: "", count: 8, imageRatio: "16:9", displayStyle: "grid" },
      configurationSchema: { title: "string", categoryId: "string", count: "number", imageRatio: "string", displayStyle: "string" },
      Editor: LatestStoriesEditor,
      PublicRenderer: (widget, context) => {
        const title = String(widget.settings.title ?? "Latest News");
        const count = Math.max(1, Math.min(20, Number(widget.settings.count ?? 8)));
        const categoryId = String(widget.settings.categoryId ?? "");
        const ratio = widget.settings.imageRatio === "4:3" ? "tenant-ratio-4-3" : widget.settings.imageRatio === "1:1" ? "tenant-ratio-square" : "tenant-ratio-16-9";
        const stories = categoryId
          ? context.newsStories.filter((story) => story.categoryId === categoryId || story.categoryIds.includes(categoryId))
          : context.newsStories;
        const style = widget.settings.displayStyle === "cards" ? "cards" : "grid";
        return (
          <section className={`tenant-widget tenant-widget-grid tenant-widget-grid--${style}`}>
            <h2>{title}</h2>
            <div>
              {stories.slice(0, count).map((story) => (
                <article key={story.href}>
                  {story.image ? <NewsStoryImage src={story.image} className={`tenant-widget-grid-image ${ratio}`} /> : null}
                  <Link href={story.href}>{story.title}</Link>
                </article>
              ))}
            </div>
          </section>
        );
      },
    },
    "category-feed": {
      identifier: "category-feed",
      displayName: "Category sections",
      version: 1,
      compatibleVersions: [1],
      defaultSettings: {},
      configurationSchema: {},
      Editor: SimpleTextEditor,
      PublicRenderer: (_widget, context) => (
        <section className="tenant-widget tenant-widget-categories">
          {context.categoryGroups.map(([categoryId, group]) => (
            <div key={categoryId}>
              <h2>{group.category}</h2>
              {group.stories.slice(0, 4).map((story) => (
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
      displayName: "Rich HTML content",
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
  };

export function getWidgetRegistryEntry(type: PageBuilderWidgetType) {
  return WIDGET_REGISTRY[type] ?? null;
}

