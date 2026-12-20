"use client";

import { Fragment, useState } from "react";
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
import { getWidgetRegistryEntry } from "@/components/page-builder/widget-registry";
import { NEWS_THEME_TEMPLATES } from "@/lib/homepage-layout";
import {
  TenantAdPlacements,
  type PublicAdSlot,
} from "./tenant-ad";

function groupStoriesByCategory(stories: TenantNewsStory[]) {
  const groups = new Map<
    string,
    { category: string; slug?: string; stories: TenantNewsStory[] }
  >();
  for (const story of stories) {
    const group = groups.get(story.categoryId) ?? {
      category: story.category,
      slug: story.categorySlug,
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
  adSlots = [],
}: {
  tenant?: PublicTenantInfo;
  homepageLayout?: HomepageLayoutConfig;
  articles?: PublicArticleItem[];
  navigationItems?: PublicNavigationItem[];
  siteDomain?: string;
  searchQuery?: string;
  searchResultCount?: number;
  usePublishedCanvas?: boolean;
  adSlots?: PublicAdSlot[];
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
  const themeTemplate = NEWS_THEME_TEMPLATES.find(
    (item) => item.id === homepageLayout.themeId,
  );
  const canvas = usePublishedCanvas
    ? homepageLayout.publishedCanvas
    : homepageLayout.canvas;

  function renderCanvasWidget(widget: PageBuilderWidgetConfig) {
    const entry = getWidgetRegistryEntry(widget.type);
    if (!entry) return null;
    if (
      widget.version !== undefined &&
      !entry.compatibleVersions.includes(widget.version)
    ) {
      return null;
    }
    return entry.PublicRenderer(widget, {
      newsStories,
      breakingStories,
      featuredStory,
      categoryGroups: latestCategoryGroups,
    });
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
      className={`demo-news-homepage portal-theme portal-theme--${homepageLayout.themeId} news-template--${themeTemplate?.categoryTemplate ?? "grid"} news-header--${themeTemplate?.header ?? "compact"} news-footer--${themeTemplate?.footer ?? "standard"}`}
      id="top"
    >
      <NewsPortalHeader
        tenant={footerTenant}
        navigationItems={menuItems}
        breakingStories={breakingStories}
        searchQuery={searchQuery}
        adSlots={adSlots}
        showBreakingTicker={
          breakingStories.length > 0 &&
          enabledWidgets.some((widget) => widget.type === "headline-ticker")
        }
      />
      <TenantAdPlacements ads={adSlots} placement="homepage-banner" />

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
                        priority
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
                          {group.stories.map((story, storyIndex) => (
                            <Fragment key={story.href}>
                              <article className="news-latest-card">
                                <a href={story.href}>
                                  <NewsStoryImage
                                    src={story.image}
                                    className="news-latest-image"
                                  />
                                  <h3>{story.title}</h3>
                                </a>
                              </article>
                              {categoryId === latestCategoryGroups[0]?.[0] &&
                              storyIndex === 0 ? (
                                <TenantAdPlacements
                                  ads={adSlots}
                                  placement="between-articles"
                                />
                              ) : null}
                            </Fragment>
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
                <div className="news-latest-side">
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
                  <TenantAdPlacements ads={adSlots} placement="sidebar" />
                </div>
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
      {canvas?.rows.length || !latestCategoryGroups.length ? (
        <>
          <TenantAdPlacements ads={adSlots} placement="sidebar" />
          <TenantAdPlacements ads={adSlots} placement="between-articles" />
        </>
      ) : null}

      <NewsPortalFooter
        tenant={footerTenant}
        domain={siteDomain ?? "localhost"}
        sections={menuItems.slice(2)}
        stories={newsStories}
        adSlots={adSlots}
      />
    </main>
  );
}
