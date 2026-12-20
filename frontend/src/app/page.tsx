import { cache } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { DemoNewsHomepage } from "@/components/public-site/demo-news-homepage";
import type { PublicNavigationItem } from "@/components/public-site/public-site-header";
import {
  fetchPublicTenantEndpoint,
  resolveTenantRequestHost,
  type PublicArticleItem,
  type PublicSiteResponse,
} from "@/lib/public-site";
import type { HomepageLayoutConfig } from "@/lib/homepage-layout";
import { formatPostType, getPublicSiteCopy } from "@/lib/public-site-copy";

const getTenantSite = cache((hostname: string, protocol: "http" | "https") =>
  fetchPublicTenantEndpoint<PublicSiteResponse>(
    "/v1/public/site",
    hostname,
    protocol,
  ),
);

export async function generateMetadata(): Promise<Metadata> {
  const { hostname, protocol, isPlatform } = await resolveTenantRequestHost();
  if (isPlatform) {
    return {
      title: "White Label News SaaS",
      description: "Multi-tenant news publishing platform.",
    };
  }

  const site = await getTenantSite(hostname, protocol);
  const copy = getPublicSiteCopy(site.homepageLayout.locale);
  const seo = site.websiteConfig?.seo ?? {};
  const canonicalBaseUrl =
    site.tenant.canonicalBaseUrl ?? `${protocol}://${hostname}`;
  const title =
    typeof seo.title === "string" && seo.title
      ? seo.title
      : site.tenant.name;
  const description =
    typeof seo.description === "string" && seo.description
      ? seo.description
      : `${site.tenant.name} — ${copy.tagline}`;
  const socialImageUrl =
    typeof seo.socialImageUrl === "string" && seo.socialImageUrl
      ? seo.socialImageUrl
      : undefined;
  return {
    title,
    description,
    alternates: {
      canonical: `${canonicalBaseUrl}/`,
      types: { "application/rss+xml": `${canonicalBaseUrl}/rss.xml` },
    },
    robots:
      seo.robots === "noindex,nofollow"
        ? { index: false, follow: false }
        : { index: true, follow: true },
    openGraph: {
      type: "website",
      title,
      description,
      url: `${canonicalBaseUrl}/`,
      siteName: site.tenant.name,
      images: socialImageUrl ? [socialImageUrl] : undefined,
    },
    twitter: {
      card: socialImageUrl ? "summary_large_image" : "summary",
      title,
      description,
      images: socialImageUrl ? [socialImageUrl] : undefined,
      site:
        typeof seo.twitterHandle === "string" && seo.twitterHandle
          ? `@${seo.twitterHandle.replace(/^@/, "")}`
          : undefined,
    },
  };
}

export default async function Home({
  searchParams,
}: {
  searchParams?: Promise<{ category?: string; type?: string; q?: string }>;
}) {
  const { hostname, protocol, isPlatform } = await resolveTenantRequestHost();

  if (isPlatform) {
    return (
      <div className="flex min-h-screen flex-col">
        <header className="flex items-center justify-between border-b border-border px-6 py-3">
          <span className="text-sm font-semibold tracking-tight">
            White-Label News SaaS
          </span>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link href="/login">
              <Button variant="ghost" size="sm">
                Sign in
              </Button>
            </Link>
          </div>
        </header>
        <main className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <div className="max-w-xl space-y-4">
            <h1 className="text-3xl font-semibold tracking-tight">
              White-Label News SaaS
            </h1>
            <p className="text-muted-foreground">
              Multi-tenant news publishing platform with first-party
              authentication, PostgreSQL Row-Level Security, and tenant-isolated
              infrastructure.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/login">
                <Button>Sign in</Button>
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const site = await getTenantSite(hostname, protocol);
  const copy = getPublicSiteCopy(site.homepageLayout.locale);
  const filters = await searchParams;
  const categoryFilter = filters?.category?.trim().toLowerCase();
  const typeFilter = filters?.type?.trim().toUpperCase();
  const searchQuery = filters?.q?.trim() ?? "";
  const visualPages = (
    Array.isArray(site.websiteConfig?.pages)
      ? site.websiteConfig.pages
      : []
  ) as Array<{
    targetType: string;
    targetId: string;
    status: "DRAFT" | "PUBLISHED";
    publishedCanvas?: HomepageLayoutConfig["publishedCanvas"];
  }>;
  const visualPage =
    (categoryFilter
      ? visualPages.find(
          (page) =>
            page.status === "PUBLISHED" &&
            page.targetType === "category" &&
            page.targetId === categoryFilter,
        )
      : undefined) ??
    visualPages.find(
      (page) =>
        page.status === "PUBLISHED" &&
        page.targetType === "homepage",
    );
  const homepageLayout: HomepageLayoutConfig = visualPage?.publishedCanvas
    ? {
        ...site.homepageLayout,
        publishedCanvas: visualPage.publishedCanvas,
      }
    : site.homepageLayout;
  const visibleArticles = site.articles.filter((article) => {
    if (
      categoryFilter &&
      !article.categories.some(
        (category) => category.slug.toLowerCase() === categoryFilter,
      )
    ) {
      return false;
    }
    if (typeFilter && article.postType.toUpperCase() !== typeFilter) {
      return false;
    }
    if (searchQuery) {
      const searchableText = [
        article.title,
        article.subtitle,
        article.summary,
        article.content,
        ...article.categories.map((category) => category.name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!searchableText.includes(searchQuery.toLowerCase())) {
        return false;
      }
    }
    return true;
  });
  const navigationItems = createNavigationItems(
    site.articles,
    site.homepageLayout.locale,
    categoryFilter,
    typeFilter,
  );

  if (
    (!categoryFilter && !typeFilter) ||
    visibleArticles.length ||
    searchQuery
  ) {
    return (
      <DemoNewsHomepage
        tenant={site.tenant}
        homepageLayout={homepageLayout}
        articles={visibleArticles}
        adSlots={site.websiteConfig?.ads ?? []}
        navigationItems={navigationItems}
        siteDomain={hostname}
        searchQuery={searchQuery}
        searchResultCount={visibleArticles.length}
      />
    );
  }

  return (
    <>
      <main
        className={`portal-theme portal-theme--${site.homepageLayout.themeId} min-h-screen bg-slate-50 text-slate-950 dark:bg-slate-950 dark:text-slate-50`}
      >
        <section
          id="latest"
          className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28"
        >
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="portal-accent text-xs font-bold uppercase tracking-[0.2em]">
              {site.tenant.name}
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              {categoryFilter
                ? copy.emptyTopicTitle
                : typeFilter
                  ? copy.emptyTypeTitle(
                      formatPostType(typeFilter, site.homepageLayout.locale),
                    )
                  : copy.emptyHomepageTitle}
            </h1>
            <p className="mx-auto mt-3 max-w-lg text-slate-600 dark:text-slate-300">
              {categoryFilter || typeFilter
                ? copy.emptyFilterMessage
                : copy.emptyHomepageMessage}
            </p>
          </div>
        </section>
      </main>
      <footer
        id="about"
        className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-8 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span className="font-bold text-slate-900 dark:text-white">
            {site.tenant.name}
          </span>
          <span>{site.tenant.organizationName || copy.tagline}</span>
        </div>
      </footer>
    </>
  );
}

function createNavigationItems(
  articles: PublicArticleItem[],
  locale: HomepageLayoutConfig["locale"],
  activeCategory?: string,
  activeType?: string,
): PublicNavigationItem[] {
  const categories = new Map<string, string>();
  for (const article of articles) {
    for (const category of article.categories ?? []) {
      categories.set(category.slug, category.name);
    }
  }

  if (categories.size) {
    return Array.from(categories.entries())
      .sort((left, right) => left[1].localeCompare(right[1]))
      .slice(0, 6)
      .map(([slug, name]) => ({
        label: name,
        href: `/?category=${encodeURIComponent(slug)}#latest`,
        active: activeCategory === slug.toLowerCase(),
      }));
  }

  return Array.from(new Set(articles.map((article) => article.postType)))
    .slice(0, 4)
    .map((type) => ({
      label: formatPostType(type, locale),
      href: `/?type=${encodeURIComponent(type)}#latest`,
      active: activeType === type.toUpperCase(),
    }));
}
