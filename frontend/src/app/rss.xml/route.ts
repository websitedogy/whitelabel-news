import { escapeXml, getPublicSeoResources, xmlResponse } from "@/lib/seo-routes";

export const dynamic = "force-dynamic";

export async function GET() {
  const { data, origin } = await getPublicSeoResources();
  if (!data || !origin) return new Response(null, { status: 404 });
  const items = data.rssArticles.map((article) => {
    const url = `${origin}/articles/${encodeURIComponent(article.slug)}`;
    return `<item><title>${escapeXml(article.title)}</title><link>${escapeXml(url)}</link><guid isPermaLink="true">${escapeXml(url)}</guid>${article.summary ? `<description>${escapeXml(article.summary)}</description>` : ""}${article.publishedAt ? `<pubDate>${escapeXml(new Date(article.publishedAt).toUTCString())}</pubDate>` : ""}</item>`;
  });
  return xmlResponse(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${escapeXml(data.seo.title || data.tenant.name)}</title><link>${escapeXml(origin)}</link><description>${escapeXml(data.seo.description || data.tenant.name)}</description><language>${data.tenant.locale === "te-IN" ? "te-IN" : "en-US"}</language>${items.join("")}</channel></rss>`,
  );
}
