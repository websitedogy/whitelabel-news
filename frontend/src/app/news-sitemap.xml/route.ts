import { escapeXml, getPublicSeoResources, xmlResponse } from "@/lib/seo-routes";

export const dynamic = "force-dynamic";

export async function GET() {
  const { data, origin } = await getPublicSeoResources();
  if (!data || !origin) return new Response(null, { status: 404 });
  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  const articles =
    data.seo.newsSitemapEnabled && data.seo.robots !== "noindex,nofollow"
    ? data.newsArticles.filter(
        (article) =>
          article.publishedAt &&
          new Date(article.publishedAt).getTime() >= cutoff,
      )
      : [];
  const entries = articles.slice(0, 1000).map((article) => {
    const url = `${origin}/articles/${encodeURIComponent(article.slug)}`;
    const date = new Date(article.publishedAt as string).toISOString();
    const language = article.language === "te" ? "te" : "en";
    return `<url><loc>${escapeXml(url)}</loc><news:news><news:publication><news:name>${escapeXml(data.seo.newsPublicationName || data.tenant.name)}</news:name><news:language>${language}</news:language></news:publication><news:publication_date>${date}</news:publication_date><news:title>${escapeXml(article.title)}</news:title></news:news></url>`;
  });
  return xmlResponse(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">${entries.join("")}</urlset>`,
  );
}
