"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PublicArticleItem, PublicTenantInfo } from "@/lib/public-site";
import type { PublicNavigationItem } from "./public-site-header";
import { NewsPortalFooter } from "./news-portal-footer";
import { NewsPortalHeader } from "./news-portal-header";
import { NewsStoryImage } from "./news-story-image";
import { buildNewsPortalNavigation } from "@/lib/news-portal-navigation";
import {
  DEFAULT_HOMEPAGE_LAYOUT,
  type HomepageLayoutConfig,
  type PageBuilderWidgetConfig,
} from "@/lib/homepage-layout";
import {
  buildTenantNewsStories,
  type TenantNewsStory,
} from "@/lib/tenant-news-stories";
import { getPublicSiteCopy } from "@/lib/public-site-copy";
import { RichArticleBody } from "./rich-article-body";

function groupStoriesByCategory(stories: TenantNewsStory[]) {
  const groups = new Map<
    string,
    { category: string; stories: TenantNewsStory[] }
  >();
  for (const story of stories) {
    const group = groups.get(story.categoryId) ?? {
      category: story.category,
      stories: [],
    };
    group.stories.push(story);
    groups.set(story.categoryId, group);
  }
  return Array.from(groups.entries());
}

export function DemoNewsHomepage({
  tenant,
  homepageLayout = DEFAULT_HOMEPAGE_LAYOUT,
  articles,
  navigationItems = [],
  siteDomain,
  searchQuery = "",
  searchResultCount,
  usePublishedCanvas = true,
}: {
  tenant?: PublicTenantInfo;
  homepageLayout?: HomepageLayoutConfig;
  articles?: PublicArticleItem[];
  navigationItems?: PublicNavigationItem[];
  siteDomain?: string;
  searchQuery?: string;
  searchResultCount?: number;
  usePublishedCanvas?: boolean;
}) {
  const locale = homepageLayout.locale;
  const copy = getPublicSiteCopy(locale);
  const newsStories = articles ? buildTenantNewsStories(articles, locale) : [];
  const brandName = tenant?.name ?? "విజయక్రాంతి";
  const brandTagline = tenant?.organizationName ?? "VOICE OF TELANGANA";
  const footerTenant: PublicTenantInfo = tenant
    ? {
        ...tenant,
        themeId: homepageLayout.themeId,
        locale: homepageLayout.locale,
      }
    : {
        name: brandName,
        organizationName: brandTagline,
        logoUrl: null,
        themeId: homepageLayout.themeId,
        locale: homepageLayout.locale,
      };
  const menuItems = buildNewsPortalNavigation(navigationItems);
  const latestStories = newsStories.slice(1);
  const latestCategoryGroups = groupStoriesByCategory(latestStories);
  const trendingStories = newsStories.slice(0, 8);
  const enabledWidgets = homepageLayout.widgets.filter(
    (widget) => widget.enabled,
  );
  const categoryGroups = groupStoriesByCategory(newsStories);
  const breakingStories = homepageLayout.breakingStories?.length
    ? homepageLayout.breakingStories
    : newsStories.slice(0, 3).map((story) => story.title);
  const [activeStory, setActiveStory] = useState(0);
  const railStories = newsStories
    .filter((_, index) => index !== activeStory)
    .slice(5, 9);
  const featuredStory = newsStories[activeStory];
  const headlines = newsStories
    .filter((_, index) => index !== activeStory)
    .slice(0, 5);
  const canvas = usePublishedCanvas
    ? homepageLayout.publishedCanvas
    : homepageLayout.canvas;

  function renderCanvasWidget(widget: PageBuilderWidgetConfig) {
    if (widget.type === "headline-ticker") {
      return (
        <div className="tenant-widget tenant-widget-ticker">
          {breakingStories.slice(0, 8).join(" • ")}
        </div>
      );
    }
    if (widget.type === "featured-story") {
      if (!featuredStory) return null;
      return (
        <article className="tenant-widget tenant-widget-featured">
          {featuredStory.image ? (
            <NewsStoryImage
              src={featuredStory.image}
              className="tenant-widget-featured-image"
            />
          ) : null}
          <span>{featuredStory.category}</span>
          <Link href={featuredStory.href}>
            <h2>{featuredStory.title}</h2>
          </Link>
        </article>
      );
    }
    if (widget.type === "latest-stories") {
      const title =
        typeof widget.settings.title === "string"
          ? widget.settings.title
          : "తాజా వార్తలు";
      const count = Math.max(
        1,
        Math.min(
          20,
          typeof widget.settings.count === "number"
            ? widget.settings.count
            : 8,
        ),
      );
      const categoryId =
        typeof widget.settings.categoryId === "string"
          ? widget.settings.categoryId
          : "";
      const imageRatio =
        widget.settings.imageRatio === "4:3" ||
        widget.settings.imageRatio === "1:1"
          ? widget.settings.imageRatio
          : "16:9";
      const displayStyle =
        widget.settings.displayStyle === "cards" ? "cards" : "grid";
      const filteredStories = categoryId
        ? newsStories.filter(
            (story) =>
              story.categoryId === categoryId ||
              story.categoryIds.includes(categoryId),
          )
        : newsStories;
      const ratioClass =
        imageRatio === "4:3"
          ? "tenant-ratio-4-3"
          : imageRatio === "1:1"
            ? "tenant-ratio-square"
            : "tenant-ratio-16-9";
      return (
        <section
          className={`tenant-widget tenant-widget-grid tenant-widget-grid--${displayStyle}`}
        >
          <h2>{title}</h2>
          <div>
            {filteredStories.slice(0, count).map((story) => (
              <article key={story.href}>
                {story.image ? (
                  <NewsStoryImage
                    src={story.image}
                    className={`tenant-widget-grid-image ${ratioClass}`}
                  />
                ) : null}
                <Link href={story.href}>{story.title}</Link>
              </article>
            ))}
          </div>
        </section>
      );
    }
    if (widget.type === "category-feed") {
      return (
        <section className="tenant-widget tenant-widget-categories">
          {latestCategoryGroups.map(([categoryId, group]) => (
            <div key={categoryId}>
              <h2>{group.category}</h2>
              {group.stories.slice(0, 4).map((story) => (
                <Link key={story.href} href={story.href}>
                  {story.title}
                </Link>
              ))}
            </div>
          ))}
        </section>
      );
    }
    if (widget.type === "trending-news") {
      const title =
        typeof widget.settings.title === "string"
          ? widget.settings.title
          : "ట్రెండింగ్ వార్తలు";
      const count = Math.max(
        1,
        Math.min(
          20,
          typeof widget.settings.count === "number"
            ? widget.settings.count
            : 8,
        ),
      );
      const stories =
        widget.settings.sort === "popular"
          ? [...trendingStories].reverse()
          : trendingStories;
      return (
        <aside className="tenant-widget tenant-widget-trending">
          <h2>{title}</h2>
          <ol>
            {stories.slice(0, count).map((story) => (
              <li key={story.href}>
                <Link href={story.href}>{story.title}</Link>
              </li>
            ))}
          </ol>
        </aside>
      );
    }
    if (widget.type === "image-banner") {
      const imageUrl =
        typeof widget.settings.imageUrl === "string"
          ? widget.settings.imageUrl
          : "";
      const title =
        typeof widget.settings.title === "string"
          ? widget.settings.title
          : "";
      const altText =
        typeof widget.settings.altText === "string"
          ? widget.settings.altText
          : title;
      const linkUrl =
        typeof widget.settings.linkUrl === "string"
          ? widget.settings.linkUrl
          : "";
      if (!imageUrl) return null;
      const banner = (
        <div className="tenant-widget tenant-widget-banner">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} alt={altText} />
          {title ? <h2>{title}</h2> : null}
        </div>
      );
      return linkUrl ? (
        <Link href={linkUrl} className="tenant-widget-banner-link">
          {banner}
        </Link>
      ) : banner;
    }
    if (widget.type === "social-links") {
      const links = Array.isArray(widget.settings.socialLinks)
        ? widget.settings.socialLinks.filter(
            (item): item is { label: string; url: string } =>
              typeof item === "object" &&
              item !== null &&
              typeof item.label === "string" &&
              typeof item.url === "string",
          )
        : [];
      return (
        <div className="tenant-widget tenant-widget-social">
          {links.map((link) => (
            <Link
              key={`${link.label}-${link.url}`}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={link.label}
            >
              {link.label}
            </Link>
          ))}
        </div>
      );
    }
    if (widget.type === "html-content") {
      const content =
        typeof widget.settings.content === "string"
          ? widget.settings.content
          : "";
      const title =
        typeof widget.settings.title === "string"
          ? widget.settings.title
          : "";
      return (
        <div className="tenant-widget tenant-widget-html">
          {title ? <h2>{title}</h2> : null}
          <RichArticleBody content={content} />
        </div>
      );
    }
    return (
      <section className="tenant-widget">
        <h2>{tenant?.name ?? brandName}</h2>
        <p>{tenant?.organizationName ?? brandTagline}</p>
      </section>
    );
  }

  function moveStory(direction: number) {
    if (newsStories.length < 2) return;
    setActiveStory(
      (current) =>
        (current + direction + newsStories.length) % newsStories.length,
    );
  }

  return (
    <main
      className={`demo-news-homepage portal-theme portal-theme--${homepageLayout.themeId}`}
      id="top"
    >
      <NewsPortalHeader
        tenant={footerTenant}
        navigationItems={menuItems}
        breakingStories={breakingStories}
        searchQuery={searchQuery}
        showBreakingTicker={
          breakingStories.length > 0 &&
          enabledWidgets.some((widget) => widget.type === "headline-ticker")
        }
      />

      {searchQuery ? (
        <section className="news-search-results news-shell" aria-live="polite">
          <div>
            <strong>వెతుకుతున్న ఫలితాలు:</strong> “{searchQuery}”
          </div>
          <p>
            {searchResultCount
              ? `${searchResultCount} వార్తలు కనుగొనబడ్డాయి`
              : "వార్తలు కనుగొనబడలేదు"}
          </p>
        </section>
      ) : null}

      {canvas?.rows.length ? (
        <div className="tenant-canvas">
          {usePublishedCanvas && canvas.customCss ? (
            <style>{canvas.customCss}</style>
          ) : null}
          {canvas.rows.map((row) => (
            <section
              key={row.id}
              className="tenant-canvas-row news-shell"
              style={{
                gap: `${row.gap ?? 16}px`,
                background: row.background ?? undefined,
              }}
            >
              {row.columns.map((column) => (
                <div
                  key={column.id}
                  className="tenant-canvas-column"
                  style={{ flexBasis: `${column.width}%` }}
                >
                  {column.widgets.map((widget) => (
                    <div key={widget.id}>
                      {renderCanvasWidget(widget)}
                    </div>
                  ))}
                </div>
              ))}
            </section>
          ))}
        </div>
      ) : null}

      {!canvas?.rows.length
        ? enabledWidgets.map((widget) => {
        if (widget.type === "headline-ticker") return null;

        if (widget.type === "featured-story") {
          return (
            <section
              key={widget.type}
              className={`news-shell news-lead-grid news-editorial-layout${railStories.length ? " has-news-rail" : ""}`}
              aria-label="ముఖ్య వార్తలు"
            >
              {featuredStory ? (
                <article
                  className={`news-featured${featuredStory.image ? "" : " news-featured-text-only"}`}
                >
                  {featuredStory.image ? (
                    <>
                      <NewsStoryImage
                        className="news-featured-image"
                        src={featuredStory.image}
                      />
                      <div className="news-featured-shade" />
                    </>
                  ) : null}
                  <span className="news-featured-category">
                    {featuredStory.category}
                  </span>
                  <a className="news-featured-title" href={featuredStory.href}>
                    {featuredStory.title}
                  </a>
                  <time className="news-featured-date">
                    {featuredStory.date}
                  </time>
                  {newsStories.length > 1 ? (
                    <>
                      <div className="news-carousel-controls">
                        <button
                          type="button"
                          onClick={() => moveStory(-1)}
                          aria-label="మునుపటి వార్త"
                        >
                          <ChevronLeft />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveStory(1)}
                          aria-label="తర్వాతి వార్త"
                        >
                          <ChevronRight />
                        </button>
                      </div>
                      <div className="news-carousel-dots" aria-label="స్లైడ్ ఎంపిక">
                        {newsStories.slice(0, 4).map((story, index) => (
                          <button
                            type="button"
                            key={story.title}
                            className={index === activeStory ? "is-active" : ""}
                            aria-label={`${index + 1}వ వార్త`}
                            aria-current={
                              index === activeStory ? "true" : undefined
                            }
                            onClick={() => setActiveStory(index)}
                          />
                        ))}
                      </div>
                    </>
                  ) : null}
                </article>
              ) : (
                <div className="news-featured news-featured-empty">
                  ప్రచురించిన వార్తలు ఇంకా లేవు
                </div>
              )}

              <aside className="news-headlines">
                <h1 className="news-section-title">టాప్ హెడ్‌లైన్స్</h1>
                {headlines.length ? (
                  <ol>
                    {headlines.map((story) => (
                      <li key={story.title}>
                        <a href={story.href}>
                          <NewsStoryImage
                            src={story.image}
                            className="news-headline-image"
                          />
                          <span>{story.title}</span>
                        </a>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="news-empty-message">
                    ఇతర ప్రచురించిన వార్తలు ఇంకా లేవు
                  </p>
                )}
              </aside>

              {railStories.length ? (
                <aside
                  className="news-headlines news-right-rail"
                  aria-label="మరిన్ని వార్తలు"
                >
                  <h2 className="news-section-title">ఇంకా వార్తలు</h2>
                  <ol>
                    {railStories.map((story) => (
                      <li key={story.title}>
                        <a href={story.href}>
                          <NewsStoryImage
                            src={story.image}
                            className="news-headline-image"
                          />
                          <span>{story.title}</span>
                        </a>
                      </li>
                    ))}
                  </ol>
                </aside>
              ) : null}
            </section>
          );
        }

        if (widget.type === "latest-stories") {
          return (
            <section
              key={widget.type}
              className="news-shell news-latest"
              id="latest"
            >
              <div className="news-latest-layout">
                <div className="news-latest-main">
                  {latestCategoryGroups.length ? (
                    latestCategoryGroups.map(([categoryId, group]) => (
                      <div className="news-category-group" key={categoryId}>
                        <h3 className="news-section-title">{group.category}</h3>
                        <div className="news-latest-grid">
                          {group.stories.map((story) => (
                            <article className="news-latest-card" key={story.href}>
                              <a href={story.href}>
                                <NewsStoryImage
                                  src={story.image}
                                  className="news-latest-image"
                                />
                                <h3>{story.title}</h3>
                              </a>
                            </article>
                          ))}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="news-empty-message">
                      ప్రచురించిన ఇతర వార్తలు ఇంకా లేవు
                    </p>
                  )}
                </div>
                {trendingStories.length ? (
                  <aside className="news-trending" aria-label="ట్రెండింగ్ వార్తలు">
                    <div className="news-trending-heading">
                      <h2>ట్రెండింగ్ వార్తలు</h2>
                      <Link href="/#latest">More News</Link>
                    </div>
                    <ol>
                      {trendingStories.map((story) => (
                        <li key={story.href}>
                          <a href={story.href}>{story.title}</a>
                        </li>
                      ))}
                    </ol>
                  </aside>
                ) : null}
              </div>
            </section>
          );
        }

        if (widget.type === "category-feed") {
          return (
            <section
              key={widget.type}
              className="news-shell news-category-feed"
              aria-label="విభాగాల వార్తలు"
            >
              {categoryGroups.map(([categoryId, group]) => (
                <div className="news-category-group" key={categoryId}>
                  <h2 className="news-section-title">{group.category}</h2>
                  <div className="news-latest-grid">
                    {group.stories.slice(0, 3).map((story) => (
                      <article className="news-latest-card" key={story.href}>
                        <a href={story.href}>
                          <NewsStoryImage
                            src={story.image}
                            className="news-latest-image"
                          />
                          <span className="news-latest-category">
                            {story.subcategory ?? story.category}
                          </span>
                          <h3>{story.title}</h3>
                        </a>
                        <time>{story.date}</time>
                      </article>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          );
        }

        return (
          <section
            key={widget.type}
            className="news-shell news-room-note"
            id="newsroom-introduction"
          >
            <h2 className="news-section-title">{copy.aboutNewsroom}</h2>
            <p>{tenant?.organizationName || copy.newsroomFallback}</p>
          </section>
        );
        })
        : null}

      <NewsPortalFooter
        tenant={footerTenant}
        domain={siteDomain ?? "localhost"}
        sections={menuItems.slice(2)}
        stories={newsStories}
      />
    </main>
  );
}
