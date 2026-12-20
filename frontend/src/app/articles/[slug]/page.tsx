import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Flame, Image as ImageIcon } from "lucide-react";
import { NewsPortalHeader } from "@/components/public-site/news-portal-header";
import { NewsPortalFooter } from "@/components/public-site/news-portal-footer";
import { NewsStoryImage } from "@/components/public-site/news-story-image";
import { RichArticleBody } from "@/components/public-site/rich-article-body";
import { buildNewsPortalNavigation } from "@/lib/news-portal-navigation";
import {
  fetchPublicTenantEndpoint,
  resolveTenantRequestHost,
  type PublicArticleDetailResponse,
  type PublicSiteResponse,
} from "@/lib/public-site";
import {
  formatPortalDate,
  formatPostType,
  getPublicSiteCopy,
} from "@/lib/public-site-copy";
import { buildTenantNewsStories } from "@/lib/tenant-news-stories";
import {
  NEWS_THEME_TEMPLATES,
  type PageBuilderCanvasConfig,
} from "@/lib/homepage-layout";
import { PublicPageCanvas } from "@/components/page-builder/public-page-canvas";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { hostname, protocol, isPlatform } = await resolveTenantRequestHost();
  if (isPlatform) return {};
  const { slug } = await params;
  const data = await fetchPublicTenantEndpoint<PublicArticleDetailResponse>(
    `/v1/public/site/articles/${encodeURIComponent(slug)}`,
    hostname,
    protocol,
  );
  return {
    title: data.article.seoTitle || data.article.title,
    description:
      data.article.metaDescription ||
      data.article.summary ||
      data.article.subtitle ||
      undefined,
    openGraph: {
      title: data.article.seoTitle || data.article.title,
      description:
        data.article.metaDescription ||
        data.article.summary ||
        data.article.subtitle ||
        undefined,
      images: data.article.imageUrl ? [data.article.imageUrl] : undefined,
    },
  };
}

export default async function PublicArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { hostname, protocol, isPlatform } = await resolveTenantRequestHost();
  if (isPlatform) {
    notFound();
  }

  const { slug } = await params;
  const [data, site] = await Promise.all([
    fetchPublicTenantEndpoint<PublicArticleDetailResponse>(
      `/v1/public/site/articles/${encodeURIComponent(slug)}`,
      hostname,
      protocol,
    ),
    fetchPublicTenantEndpoint<PublicSiteResponse>(
      "/v1/public/site",
      hostname,
      protocol,
    ),
  ]);

  const { tenant, article } = data;
  const category = article.categories?.[0];
  const tenantHeadlines = buildTenantNewsStories(site.articles, tenant.locale);
  const articleCanvasPage = (
    Array.isArray(site.websiteConfig?.pages)
      ? site.websiteConfig.pages
      : []
  ).find(
    (page) =>
      page.targetType === "article" &&
      page.targetId === slug &&
      page.status === "PUBLISHED",
  ) as
    | { publishedCanvas?: PageBuilderCanvasConfig }
    | undefined;
  const themeTemplate = NEWS_THEME_TEMPLATES.find(
    (item) => item.id === tenant.themeId,
  );
  const topHeadlines = tenantHeadlines.slice(0, 5);
  const copy = getPublicSiteCopy(tenant.locale);
  const displayDate = article.publishedAt ?? article.createdAt;
  const navigationItems = article.categories?.length
    ? article.categories.map((category) => ({
        label: category.name,
        href: `/?category=${encodeURIComponent(category.slug)}#latest`,
      }))
    : [
        {
          label: formatPostType(article.postType, tenant.locale),
          href: `/?type=${encodeURIComponent(article.postType)}#latest`,
        },
      ];

  return (
    <main
      id="top"
      className={`portal-theme portal-theme--${tenant.themeId} news-template--${themeTemplate?.articleTemplate ?? "classic"} min-h-screen bg-white text-slate-950 dark:bg-slate-950 dark:text-slate-50`}
    >
      <NewsPortalHeader
        tenant={tenant}
        navigationItems={buildNewsPortalNavigation(navigationItems)}
        breakingStories={[article.title]}
      />
      {articleCanvasPage?.publishedCanvas?.rows.length ? (
        <PublicPageCanvas
          canvas={articleCanvasPage.publishedCanvas}
          newsStories={tenantHeadlines}
          breakingStories={[article.title]}
          featuredStory={tenantHeadlines[0]}
        />
      ) : null}
      <div className="news-article-page">
        <nav className="news-article-breadcrumbs" aria-label="Breadcrumb">
          <Link href="/">హోమ్</Link>
          <span aria-hidden="true">/</span>
          {category ? (
            <Link href={`/?category=${encodeURIComponent(category.slug)}#latest`}>
              {category.name}
            </Link>
          ) : (
            <Link href={`/?type=${encodeURIComponent(article.postType)}#latest`}>
              {formatPostType(article.postType, tenant.locale)}
            </Link>
          )}
          <span aria-hidden="true">/</span>
          <span className="news-article-breadcrumb-current">{article.title}</span>
        </nav>

        <div className="news-article-layout">
        <article className="news-article">
          <header className="news-article-header">
            <h1>{article.title}</h1>
            {article.subtitle || article.summary ? (
              <p className="news-article-deck">
                {article.subtitle || article.summary}
              </p>
            ) : null}

          </header>

          {article.imageUrl ? (
            <figure className="news-article-hero">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={article.imageUrl} alt={article.title} />
            </figure>
          ) : (
            <div className="news-article-no-cover" role="status">
              <ImageIcon aria-hidden="true" />
              <span>No cover image has been added to this story yet</span>
            </div>
          )}

          <div className="news-article-content">
            {article.summary && article.subtitle ? (
              <p className="news-article-summary">{article.summary}</p>
            ) : null}
            {article.content ? (
              <RichArticleBody content={article.content} />
            ) : article.summary && !article.subtitle ? (
              <p>{article.summary}</p>
            ) : (
              <p className="text-slate-500">{copy.missingBody}</p>
            )}

            {article.categories?.length ? (
              <div className="news-article-topics">
                <span>Topics:</span>
                {article.categories.map((item) => (
                  <Link
                    key={item.id}
                    href={`/?category=${encodeURIComponent(item.slug)}#latest`}
                  >
                    {item.name}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        </article>
        <aside className="news-article-sidebar" aria-label="Top headlines and sections">
          <section className="news-article-sidebar-section">
            <h2>
              <span className="news-article-sidebar-accent" />
              Top Headlines
            </h2>
            {topHeadlines.length ? (
              <ul className="news-article-top-headlines-list">
                {topHeadlines.map((item) => (
                  <li key={`${item.title}-${item.href}`}>
                    <Link
                      className="news-article-headline-link"
                      href={item.href}
                    >
                      <NewsStoryImage
                        src={item.image}
                        className="news-article-headline-image"
                      />
                      <span className="news-article-headline-copy">
                        <strong>{item.title}</strong>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="news-article-sidebar-empty">
                Headlines will appear here as stories are published.
              </p>
            )}
          </section>

          <section className="news-article-trending">
            <h2><Flame aria-hidden="true" /> Explore Sections</h2>
            <ol>
              {buildNewsPortalNavigation(navigationItems)
                .slice(2, 7)
                .map((item, index) => (
                  <li key={`${item.label}-${item.href}`}>
                    <Link href={item.href}>
                      <span>{index + 1}</span>
                      {item.label}
                    </Link>
                  </li>
                ))}
            </ol>
          </section>
        </aside>
        </div>
      </div>
      <NewsPortalFooter
        tenant={tenant}
        domain={hostname}
        sections={buildNewsPortalNavigation(navigationItems).slice(2)}
        stories={[
          {
            title: article.title,
            href: `/articles/${encodeURIComponent(article.slug)}`,
            category:
              article.categories?.[0]?.name ||
              formatPostType(article.postType, tenant.locale),
            date: formatPortalDate(displayDate, "en-US"),
          },
        ]}
      />
    </main>
  );
}
