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
  const pages = (
    Array.isArray(site.websiteConfig?.pages)
      ? site.websiteConfig.pages
      : []
  ) as unknown as TenantVisualPage[];
  const page = pages.find(
    (item) =>
      item.status === "PUBLISHED" &&
      (item.targetType === "static" ||
        item.targetType === "contact" ||
        item.targetType === "about") &&
      (item.targetId === slug || item.slug === slug),
  );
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
      />
    </main>
  );
}
