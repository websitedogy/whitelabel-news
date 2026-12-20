import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicPageCanvas } from "@/components/page-builder/public-page-canvas";
import { NewsPortalFooter } from "@/components/public-site/news-portal-footer";
import { NewsPortalHeader } from "@/components/public-site/news-portal-header";
import { buildNewsPortalNavigation } from "@/lib/news-portal-navigation";
import {
  fetchPublicTenantEndpoint,
  resolveTenantRequestHost,
  type PublicSiteResponse,
} from "@/lib/public-site";
import { buildTenantNewsStories } from "@/lib/tenant-news-stories";
import type { PageBuilderCanvasConfig } from "@/lib/homepage-layout";

interface TenantVisualPage {
  id: string;
  targetType: "static" | "contact" | "about";
  targetId: string;
  title: string;
  slug?: string;
  status: "DRAFT" | "PUBLISHED";
  content?: string;
  publishedCanvas?: PageBuilderCanvasConfig;
}

function findPublishedVisualPage(
  site: PublicSiteResponse,
  slug: string,
): TenantVisualPage | undefined {
  const pages = (
    Array.isArray(site.websiteConfig?.pages)
      ? site.websiteConfig.pages
      : []
  ) as unknown as TenantVisualPage[];
  return pages.find(
    (item) =>
      item.status === "PUBLISHED" &&
      (item.targetType === "static" ||
        item.targetType === "contact" ||
        item.targetType === "about") &&
      (item.targetId === slug || item.slug === slug),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { hostname, protocol, isPlatform } = await resolveTenantRequestHost();
  if (isPlatform) return {};
  const { slug } = await params;
  const site = await fetchPublicTenantEndpoint<PublicSiteResponse>(
    "/v1/public/site",
    hostname,
    protocol,
  );
  const page = findPublishedVisualPage(site, slug);
  if (!page) return {};
  const canonicalBaseUrl =
    site.tenant.canonicalBaseUrl ?? `${protocol}://${hostname}`;
  const canonicalUrl = `${canonicalBaseUrl}/${encodeURIComponent(slug)}`;
  const description =
    page.content?.replace(/\s+/g, " ").trim().slice(0, 160) ||
    (typeof site.websiteConfig?.seo.description === "string"
      ? site.websiteConfig.seo.description
      : undefined);
  const image =
    typeof site.websiteConfig?.seo.socialImageUrl === "string"
      ? site.websiteConfig.seo.socialImageUrl
      : undefined;
  return {
    title: page.title,
    description,
    alternates: { canonical: canonicalUrl },
    robots:
      site.websiteConfig?.seo.robots === "noindex,nofollow"
        ? { index: false, follow: false }
        : { index: true, follow: true },
    openGraph: {
      type: "website",
      title: page.title,
      description,
      url: canonicalUrl,
      siteName: site.tenant.name,
      images: image ? [image] : undefined,
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: page.title,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function PublicTenantVisualPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { hostname, protocol, isPlatform } = await resolveTenantRequestHost();
  if (isPlatform) notFound();
  const { slug } = await params;
  const site = await fetchPublicTenantEndpoint<PublicSiteResponse>(
    "/v1/public/site",
    hostname,
    protocol,
  );
  const page = findPublishedVisualPage(site, slug);
  if (!page) notFound();

  const newsStories = buildTenantNewsStories(site.articles, site.tenant.locale);
  const navigationItems = buildNewsPortalNavigation([]);

  return (
    <main
      id="top"
      className={`portal-theme portal-theme--${site.homepageLayout.themeId} min-h-screen bg-white text-slate-950`}
    >
      <NewsPortalHeader
        tenant={site.tenant}
        navigationItems={navigationItems}
        breakingStories={newsStories.slice(0, 3).map((story) => story.title)}
        adSlots={site.websiteConfig?.ads ?? []}
      />
      <div className="news-shell py-8">
        <h1 className="mb-6 text-3xl font-bold">{page.title}</h1>
        {page.publishedCanvas?.rows.length ? (
          <PublicPageCanvas
            canvas={page.publishedCanvas}
            newsStories={newsStories}
          />
        ) : page.content ? (
          <div className="whitespace-pre-line">{page.content}</div>
        ) : null}
      </div>
      <NewsPortalFooter
        tenant={site.tenant}
        domain={hostname}
        sections={[]}
        stories={newsStories}
        adSlots={site.websiteConfig?.ads ?? []}
      />
    </main>
  );
}
