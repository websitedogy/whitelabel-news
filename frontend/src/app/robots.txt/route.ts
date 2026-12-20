import { getPublicSeoResources } from "@/lib/seo-routes";

export const dynamic = "force-dynamic";

export async function GET() {
  const { data, origin } = await getPublicSeoResources();
  const directives = data?.seo.robots === "noindex,nofollow"
    ? ["User-agent: *", "Disallow: /"]
    : ["User-agent: *", "Allow: /", "Disallow: /admin/", "Disallow: /api/"];
  if (data?.seo.sitemapEnabled && data.seo.robots !== "noindex,nofollow" && origin) {
    directives.push(`Sitemap: ${origin}/sitemap.xml`);
  }
  if (data?.seo.newsSitemapEnabled && data.seo.robots !== "noindex,nofollow" && origin) {
    directives.push(`Sitemap: ${origin}/news-sitemap.xml`);
  }
  return new Response(directives.join("\n") + "\n", {
    status: data ? 200 : 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
    },
  });
}
