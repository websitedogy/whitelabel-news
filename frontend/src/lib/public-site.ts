import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type {
  HomepageLayoutConfig,
  HomepageLocale,
  HomepageThemeId,
} from "@/lib/homepage-layout";
import type { PublicAdSlot } from "@/components/public-site/tenant-ad";

export interface PublicArticleItem {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  subtitle: string | null;
  content: string | null;
  imageUrl: string | null;
  tags: string[];
  postType: string;
  seoTitle?: string | null;
  metaDescription?: string | null;
  focusKeyword?: string | null;
  isPillarContent?: boolean;
  language?: "te" | "en";
  translationGroupId?: string | null;
  socialTitle?: string | null;
  socialDescription?: string | null;
  noIndex?: boolean;
  isBreaking?: boolean;
  authors?: Array<{ id: string; name: string | null }>;
  relatedArticles?: Array<{
    id: string;
    slug: string;
    title: string;
    summary: string | null;
    imageUrl: string | null;
  }>;
  translations?: Array<{
    id: string;
    slug: string;
    language: "te" | "en";
  }>;
  categories: Array<{
    id: string;
    name: string;
    slug: string;
    parentId: string | null;
    parentName: string | null;
    parentSlug?: string | null;
    grandparentName?: string | null;
  }>;
  publishedAt: string | null;
  createdAt: string;
  updatedAt?: string;
  authorName: string | null;
}

export interface PublicTenantInfo {
  name: string;
  organizationName: string | null;
  logoUrl: string | null;
  themeId: HomepageThemeId;
  locale: HomepageLocale;
  canonicalBaseUrl?: string | null;
}

export interface PublicSiteResponse {
  tenant: PublicTenantInfo;
  homepageLayout: HomepageLayoutConfig;
  websiteConfig?: {
    seo: Record<string, unknown>;
    menus: Record<string, unknown>[];
    pages: Record<string, unknown>[];
    ads: PublicAdSlot[];
    addons: Record<string, unknown>[];
  };
  articles: PublicArticleItem[];
}

export interface PublicArticleDetailResponse {
  tenant: PublicTenantInfo;
  article: PublicArticleItem;
  websiteConfig?: {
    ads: PublicAdSlot[];
    seo?: Record<string, unknown>;
  };
}

export function isPlatformHost(hostname: string): boolean {
  const platformDomain =
    process.env.NEXT_PUBLIC_PLATFORM_DOMAIN?.trim().toLowerCase();
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    (platformDomain !== undefined && hostname === platformDomain)
  );
}

export async function resolveTenantRequestHost(): Promise<{
  hostname: string;
  protocol: "http" | "https";
  isPlatform: boolean;
}> {
  const requestHeaders = await headers();
  const rawHost =
    requestHeaders.get("host") ?? requestHeaders.get("x-forwarded-host") ?? "";
  const firstHost = rawHost.split(",")[0].trim();
  let hostname = "";
  if (firstHost) {
    try {
      hostname = new URL(`http://${firstHost}`).hostname.toLowerCase();
    } catch {
      notFound();
    }
  }

  const forwardedProtocol = requestHeaders
    .get("x-forwarded-proto")
    ?.split(",")[0]
    .trim()
    .toLowerCase();
  const protocol: "http" | "https" =
    forwardedProtocol === "http" || forwardedProtocol === "https"
      ? forwardedProtocol
      : process.env.NODE_ENV === "production"
        ? "https"
        : "http";

  return {
    hostname,
    protocol,
    isPlatform: !hostname || isPlatformHost(hostname),
  };
}

export async function fetchPublicTenantEndpoint<T>(
  path: string,
  hostname: string,
  protocol: "http" | "https",
): Promise<T> {
  const apiBase = (
    process.env.BACKEND_INTERNAL_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "http://127.0.0.1:4000/api"
  ).replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const cacheUrl = new URL(`${apiBase}${normalizedPath}`);
  cacheUrl.searchParams.set("__tenantCache", hostname);
  const response = await fetch(cacheUrl, {
    headers: { Origin: `${protocol}://${hostname}` },
    next: { revalidate: 60 },
  });
  if (response.status === 403 || response.status === 404) {
    notFound();
  }
  if (!response.ok) {
    throw new Error(`Tenant website request failed (${response.status}).`);
  }
  return (await response.json()) as T;
}
