import {
  fetchPublicTenantEndpoint,
  resolveTenantRequestHost,
} from "@/lib/public-site";

interface SeoArticle {
  slug: string;
  noIndex: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

export interface PublicSeoResources {
  tenant: {
    name: string;
    canonicalBaseUrl: string | null;
    locale: "te-IN" | "en-US";
  };
  seo: {
    title: string;
    description: string;
    socialImageUrl: string;
    robots: "index,follow" | "noindex,nofollow";
    sitemapEnabled: boolean;
    twitterHandle: string;
    newsSitemapEnabled: boolean;
    newsPublicationName: string;
  };
  articles: SeoArticle[];
  rssArticles: Array<{
    slug: string;
    title: string;
    summary: string | null;
    publishedAt: string | null;
  }>;
  newsArticles: Array<{
    slug: string;
    title: string;
    language: "te" | "en";
    publishedAt: string;
  }>;
  pages: Array<{ slug: string; title: string }>;
}

export async function getPublicSeoResources(): Promise<{
  data: PublicSeoResources | null;
  origin: string | null;
}> {
  const request = await resolveTenantRequestHost();
  if (request.isPlatform) return { data: null, origin: null };
  const data = await fetchPublicTenantEndpoint<PublicSeoResources>(
    "/v1/public/site/seo",
    request.hostname,
    request.protocol,
  );
  return {
    data,
    origin:
      data.tenant.canonicalBaseUrl ??
      `${request.protocol}://${request.hostname}`,
  };
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function xmlResponse(body: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
    },
  });
}
