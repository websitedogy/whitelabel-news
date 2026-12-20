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
import { TenantAdPlacements } from "@/components/public-site/tenant-ad";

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
  const title =
    data.article.socialTitle || data.article.seoTitle || data.article.title;
  const description =
    data.article.socialDescription ||
    data.article.metaDescription ||
    data.article.summary ||
    data.article.subtitle ||
    undefined;
  const canonicalBaseUrl =
    data.tenant.canonicalBaseUrl ?? `${protocol}://${hostname}`;
  const canonicalUrl = `${canonicalBaseUrl}/articles/${encodeURIComponent(data.article.slug)}`;
  const seo = data.websiteConfig?.seo ?? {};
  const socialImage =
    data.article.imageUrl ||
    (typeof seo.socialImageUrl === "string" ? seo.socialImageUrl : undefined);
  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    robots:
      data.article.noIndex || seo.robots === "noindex,nofollow"
        ? { index: false, follow: false }
        : { index: true, follow: true },
    openGraph: {
      type: "article",
      title,
      description,
      url: canonicalUrl,
      siteName: data.tenant.name,
      publishedTime: data.article.publishedAt ?? undefined,
      modifiedTime: data.article.updatedAt,
      images: socialImage ? [socialImage] : undefined,
    },
    twitter: {
      card: socialImage ? "summary_large_image" : "summary",
      title,
      description,
      images: socialImage ? [socialImage] : undefined,
      site:
        typeof seo.twitterHandle === "string" && seo.twitterHandle
          ? `@${seo.twitterHandle.replace(/^@/, "")}`
          : undefined,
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
  const canonicalBaseUrl =
    tenant.canonicalBaseUrl ?? `${protocol}://${hostname}`;
  const articleUrl = `${canonicalBaseUrl}/articles/${encodeURIComponent(article.slug)}`;
  const shareText = `${article.socialTitle || article.title} ${articleUrl}`;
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
  const articleCanonicalUrl = articleUrl;
  const publisher = {
    "@type": "Organization",
    name: tenant.name,
    ...(tenant.logoUrl
      ? {
          logo: {
            "@type": "ImageObject",
            url: tenant.logoUrl,
          },
        }
      : {}),
  };
  const structuredNewsArticle = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": articleCanonicalUrl,
    },
    headline: article.title,
    ...(article.summary ? { description: article.summary } : {}),
    ...(article.imageUrl ? { image: [article.imageUrl] } : {}),
    ...(article.publishedAt ? { datePublished: article.publishedAt } : {}),
    ...(article.updatedAt ? { dateModified: article.updatedAt } : {}),
    author: article.authors?.length
      ? article.authors.map((author) => ({
          "@type": "Person",
          name: author.name || tenant.name,
        }))
      : article.authorName
        ? { "@type": "Person", name: article.authorName }
        : publisher,
    publisher,
    ...(category ? { articleSection: category.name } : {}),
    inLanguage: article.language === "te" ? "te-IN" : "en-US",
    isAccessibleForFree: true,
  };
  const structuredBreadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${canonicalBaseUrl}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: category?.name || formatPostType(article.postType, tenant.locale),
        item: category
          ? `${canonicalBaseUrl}/?category=${encodeURIComponent(category.slug)}`
          : `${canonicalBaseUrl}/?type=${encodeURIComponent(article.postType)}`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: article.title,
        item: articleCanonicalUrl,
      },
    ],
  };
  const jsonLd = JSON.stringify([
    structuredNewsArticle,
    structuredBreadcrumbs,
  ]).replace(/</g, "\\u003c");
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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      <NewsPortalHeader
        tenant={tenant}
        navigationItems={buildNewsPortalNavigation(navigationItems)}
        breakingStories={[article.title]}
        adSlots={site.websiteConfig?.ads ?? []}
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
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
              {article.authors?.length
                ? `By ${article.authors
                    .map((author) => author.name)
                    .filter(Boolean)
                    .join(", ")}`
                : article.authorName
                  ? `By ${article.authorName}`
                  : null}
              {article.publishedAt ? (
                <time dateTime={article.publishedAt}>
                  {(article.authors?.length || article.authorName ? " · " : "") +
                    formatPortalDate(article.publishedAt, "en-US")}
                </time>
              ) : null}
            </p>
            {article.translations?.length ? (
              <nav
                className="mt-3 flex flex-wrap gap-3 text-sm"
                aria-label="Available translations"
              >
                {article.translations.map((translation) => (
                  <Link
                    key={translation.id}
                    href={`/articles/${encodeURIComponent(translation.slug)}`}
                    hrefLang={translation.language}
                    className="text-blue-700 underline dark:text-blue-300"
                  >
                    {translation.language === "te" ? "తెలుగు" : "English"}
                  </Link>
                ))}
              </nav>
            ) : null}

          </header>

          {article.imageUrl ? (
            <figure className="news-article-hero">
              <NewsStoryImage
                src={article.imageUrl}
                alt={article.title}
                className="news-article-hero-image"
                priority
              />
            </figure>
          ) : (
            <div className="news-article-no-cover" role="status">
              <ImageIcon aria-hidden="true" />
              <span>No cover image has been added to this story yet</span>
            </div>
          )}

          <TenantAdPlacements
            ads={site.websiteConfig?.ads}
            placement="in-article"
          />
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
            <nav
              className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4 text-sm"
              aria-label="Share this story"
            >
              <span className="font-semibold">Share:</span>
              <a
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(articleUrl)}`}
                target="_blank"
                rel="noreferrer"
                className="text-blue-700 underline dark:text-blue-300"
              >
                Facebook
              </a>
              <a
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noreferrer"
                className="text-blue-700 underline dark:text-blue-300"
              >
                X
              </a>
              {site.websiteConfig?.addons.some(
                (addon) => addon.id === "whatsapp-sharing",
              ) ? (
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-700 underline dark:text-blue-300"
                >
                  WhatsApp
                </a>
              ) : null}
            </nav>
            {article.relatedArticles?.length ? (
              <section className="mt-8 border-t border-slate-200 pt-5">
                <h2 className="mb-4 text-xl font-semibold">Related stories</h2>
                <ul className="grid gap-4 sm:grid-cols-2">
                  {article.relatedArticles.map((related) => (
                    <li key={related.id} className="border border-slate-200">
                      <Link
                        href={`/articles/${encodeURIComponent(related.slug)}`}
                        className="block p-3 hover:bg-slate-50 dark:hover:bg-slate-900"
                      >
                        {related.imageUrl ? (
                          <NewsStoryImage
                            src={related.imageUrl}
                            className="mb-3 aspect-video w-full object-cover"
                          />
                        ) : null}
                        <h3 className="font-semibold">{related.title}</h3>
                        {related.summary ? (
                          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                            {related.summary}
                          </p>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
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
          <TenantAdPlacements
            ads={site.websiteConfig?.ads}
            placement="sidebar"
          />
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
        adSlots={site.websiteConfig?.ads ?? []}
      />
    </main>
  );
}
