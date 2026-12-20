import type { PublicArticleItem } from "@/lib/public-site";
import type { HomepageLocale } from "@/lib/homepage-layout";
import { formatPortalDate, formatPostType } from "@/lib/public-site-copy";

export interface TenantNewsStory {
  categoryId: string;
  categoryIds: string[];
  category: string;
  subcategory: string | null;
  title: string;
  summary: string | null;
  image: string | null;
  date: string;
  href: string;
  authorName?: string | null;
  postType?: string;
  tags?: string[];
  categorySlug?: string;
}

export function buildTenantNewsStories(
  articles: PublicArticleItem[],
  locale: HomepageLocale,
): TenantNewsStory[] {
  return articles.map((article) => {
    const category =
      article.categories.find((item) => item.parentId) ?? article.categories[0];
    const fallbackCategory = formatPostType(article.postType, locale);
    return {
      categoryId: category?.parentId ?? category?.id ?? fallbackCategory,
      categoryIds: article.categories.map((item) => item.id),
      category: category?.parentName ?? category?.name ?? fallbackCategory,
      subcategory: category?.parentId ? category.name : null,
      title: article.title,
      summary: article.subtitle?.trim() || article.summary?.trim() || null,
      image: article.imageUrl,
      date: formatPortalDate(article.publishedAt ?? article.createdAt, "en-US"),
      href: `/articles/${encodeURIComponent(article.slug)}`,
      authorName: article.authorName,
      postType: article.postType,
      tags: article.tags,
      categorySlug: category?.parentSlug ?? category?.slug,
    };
  });
}
