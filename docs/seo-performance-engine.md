# Tenant SEO and performance

SEO settings are stored per tenant in `TenantWebsiteConfig.seo` and managed
from **Admin → SEO**. Unknown settings are rejected, social preview images must
use HTTPS, and Google News publication details are required when its sitemap is
enabled.

## Canonical domains and metadata

Public pages use the tenant's primary custom domain only when it is active,
verified, routed, SSL-enabled, and not expired. If no eligible primary domain
exists, public metadata falls back to the validated request host. Article URLs
use `/articles/{slug}`; homepage, article, and published static-page metadata
all emit canonical links. Article pages also emit Open Graph, Twitter card,
`NewsArticle`, and `BreadcrumbList` metadata.

## Public discovery routes

- `/sitemap.xml` lists the homepage, published articles, and published static
  pages. `noIndex` articles are omitted; site-wide no-index settings return an
  empty sitemap.
- `/robots.txt` follows the tenant index setting and advertises enabled
  sitemaps.
- `/rss.xml` contains up to 50 recent published articles.
- `/news-sitemap.xml` is tenant-controlled and includes up to 1,000 articles
  published in the last 48 hours.

All feed and sitemap output is XML-escaped and uses the tenant's canonical
domain. Discovery data is fetched with a 60-second, host-keyed cache to prevent
cross-tenant cache reuse.

## Image and rendering performance

Cloudflare Images delivery URLs use Next.js image optimization. Other approved
image URLs remain lazy-loaded browser images; the article hero and homepage
featured image are prioritized, and remaining images decode asynchronously.
Public data fetches are cached for 60 seconds per tenant host.

These are delivery optimizations, not a Core Web Vitals analytics dashboard.
No browser performance measurements are transmitted or stored by this feature.
