import { getPublicSeoResources, xmlResponse } from "@/lib/seo-routes";

export const dynamic = "force-dynamic";

export async function GET() {
  const { data, origin } = await getPublicSeoResources();
  if (!data || !origin) return new Response(null, { status: 404 });
  if (!data.seo.sitemapEnabled || data.seo.robots === "noindex,nofollow") {
    return xmlResponse('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
  }
  const entries = [
    `<url><loc>${origin}/</loc></url>`,
    ...data.pages.map(
      (page) =>
        `<url><loc>${origin}/${encodeURIComponent(page.slug)}</loc></url>`,
    ),
    ...data.articles.filter((article) => !article.noIndex).map((article) => {
      const lastModified = article.updatedAt || article.publishedAt;
      return `<url><loc>${origin}/articles/${encodeURIComponent(article.slug)}</loc>${lastModified ? `<lastmod>${escapeXml(new Date(lastModified).toISOString())}</lastmod>` : ""}</url>`;
    }),
  ];
  return xmlResponse(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join("")}</urlset>`,
  );
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
