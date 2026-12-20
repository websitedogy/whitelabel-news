"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Upload,
} from "lucide-react";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import { useWorkspaceContext } from "@/components/dashboard/workspace-context";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ArticleCategory {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  parentName: string | null;
  grandparentName?: string | null;
  articleCount?: number;
  regionLevel?: "GENERAL" | "DISTRICT" | "MANDAL" | "VILLAGE";
}

interface EditableArticle {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  subtitle: string | null;
  content: string | null;
  imageUrl: string | null;
  status:
    | "DRAFT"
    | "IN_REVIEW"
    | "APPROVED"
    | "SCHEDULED"
    | "PUBLISHED"
    | "ARCHIVED";
  categoryIds: string[];
  tags: string[];
  postType: string;
  seoTitle: string | null;
  metaDescription: string | null;
  focusKeyword: string | null;
  isPillarContent: boolean;
  language: "te" | "en";
  translationGroupId: string | null;
  isBreaking: boolean;
  socialTitle: string | null;
  socialDescription: string | null;
  noIndex: boolean;
  authorIds: string[];
  relatedArticleIds: string[];
  assignments: Array<{
    userId: string;
    role: "EDITOR" | "REVIEWER";
  }>;
  scheduledAt?: string | null;
}

interface EditorialMember {
  id: string;
  name: string | null;
  role: string;
}

interface ArticleListItem {
  id: string;
  title: string;
  status: EditableArticle["status"];
}

interface ArticleRevision {
  id: string;
  title: string | null;
  status: string | null;
  createdAt: string;
  createdByName: string | null;
}

interface MediaAssetOption {
  id: string;
  publicUrl: string;
  fileName: string;
  contentType: string;
  altText: string;
}

type ArticlePayload = {
  title: string;
  slug: string;
  summary?: string;
  subtitle?: string;
  content?: string;
  imageUrl?: string;
  categoryIds: string[];
  tags: string[];
  postType: string;
  seoTitle?: string;
  metaDescription?: string;
  focusKeyword?: string;
  isPillarContent: boolean;
  language: "te" | "en";
  translationGroupId?: string;
  isBreaking: boolean;
  socialTitle?: string;
  socialDescription?: string;
  noIndex: boolean;
  authorIds: string[];
  relatedArticleIds: string[];
  assignments: Array<{
    userId: string;
    role: "EDITOR" | "REVIEWER";
  }>;
};

interface FeaturedImageUploadResponse {
  key: string;
  uploadUrl: string;
  publicUrl: string;
  contentType: string;
}

const MAX_FEATURED_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_FEATURED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

const PANEL_CLASS = "border border-[#c3c4c7] bg-white shadow-sm";
const PANEL_HEADING_CLASS =
  "flex items-center justify-between border-b border-[#c3c4c7] px-4 py-3 text-sm font-semibold text-[#1d2327]";

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function SeoScore({
  title,
  summary,
  keyword,
  content,
  slug,
}: {
  title: string;
  summary: string;
  keyword: string;
  content: string;
  slug: string;
}) {
  const plainText = content
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const checks = [
    {
      label: "Add focus keyword to the SEO title.",
      done: Boolean(
        keyword && title.toLowerCase().includes(keyword.toLowerCase()),
      ),
    },
    {
      label: "Add focus keyword to the meta description.",
      done: Boolean(
        keyword && summary.toLowerCase().includes(keyword.toLowerCase()),
      ),
    },
    {
      label: "Use focus keyword in the URL slug.",
      done: Boolean(keyword && slug.toLowerCase().includes(slugify(keyword))),
    },
    {
      label: "Mention focus keyword in the introduction.",
      done: Boolean(
        keyword &&
        plainText.slice(0, 150).toLowerCase().includes(keyword.toLowerCase()),
      ),
    },
    {
      label: "Write at least 300 words of content.",
      done: plainText.split(/\s+/).filter(Boolean).length >= 300,
    },
    {
      label: "SEO title (30–60 chars) and meta description (120–160 chars).",
      done:
        title.length >= 30 &&
        title.length <= 60 &&
        summary.length >= 120 &&
        summary.length <= 160,
    },
  ];
  const score = Math.round(
    (checks.filter((item) => item.done).length / checks.length) * 100,
  );

  return (
    <div className="mt-4 border border-slate-200 text-xs">
      <div className="bg-slate-50 px-3 py-2 font-semibold text-slate-700">
        Basic SEO <span className="float-right">{score} / 100</span>
      </div>
      {checks.map((item) => (
        <div
          key={item.label}
          className="flex items-center gap-2 border-t border-slate-100 px-3 py-2"
        >
          <span className={item.done ? "text-emerald-600" : "text-red-500"}>
            {item.done ? "✓" : "×"}
          </span>
          <span className="text-slate-700">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

export function ArticleEditor({ articleId }: { articleId?: string }) {
  const router = useRouter();
  const { getToken } = useAuth();
  const { session } = useWorkspaceContext();
  const [categories, setCategories] = useState<ArticleCategory[]>([]);
  const [editorialTeam, setEditorialTeam] = useState<EditorialMember[]>([]);
  const [articleOptions, setArticleOptions] = useState<ArticleListItem[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAssetOption[]>([]);
  const [revisions, setRevisions] = useState<ArticleRevision[]>([]);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [subtitle, setSubtitle] = useState("");
  const [summary, setSummary] = useState("");
  const [content, setContent] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [tagsText, setTagsText] = useState("");
  const [postType, setPostType] = useState("NEWS");
  const [seoTitle, setSeoTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [focusKeyword, setFocusKeyword] = useState("");
  const [isPillarContent, setIsPillarContent] = useState(false);
  const [language, setLanguage] = useState<"te" | "en">("te");
  const [translationGroupId, setTranslationGroupId] = useState("");
  const [isBreaking, setIsBreaking] = useState(false);
  const [socialTitle, setSocialTitle] = useState("");
  const [socialDescription, setSocialDescription] = useState("");
  const [noIndex, setNoIndex] = useState(false);
  const [authorIds, setAuthorIds] = useState<string[]>([]);
  const [relatedArticleIds, setRelatedArticleIds] = useState<string[]>([]);
  const [reviewerId, setReviewerId] = useState("");
  const [assignedEditorId, setAssignedEditorId] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [status, setStatus] = useState<EditableArticle["status"]>("DRAFT");
  const [loading, setLoading] = useState(Boolean(articleId));
  const [saving, setSaving] = useState(false);
  const [uploadingFeaturedImage, setUploadingFeaturedImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [categorySearch, setCategorySearch] = useState("");
  const [categoryTab, setCategoryTab] = useState<"ALL" | "USED">("ALL");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryParentId, setNewCategoryParentId] = useState("");
  const [newCategoryRegionLevel, setNewCategoryRegionLevel] =
    useState<ArticleCategory["regionLevel"]>("GENERAL");
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [addingCategory, setAddingCategory] = useState(false);
  const [seoTab, setSeoTab] = useState("General");
  const featuredImageInputRef = useRef<HTMLInputElement>(null);

  const tenantDomain =
    session.activeTenant?.primaryDomain || "your-tenant-domain";
  const [tenantOrigin, setTenantOrigin] = useState(`https://${tenantDomain}`);
  const publicUrl = useMemo(
    () => `${tenantOrigin}/articles/${slug || "your-post"}`,
    [slug, tenantOrigin],
  );

  useEffect(() => {
    const port = window.location.port ? `:${window.location.port}` : "";
    setTenantOrigin(`${window.location.protocol}//${tenantDomain}${port}`);
  }, [tenantDomain]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const [categoryRows, team, articleRows, mediaRows, article] =
        await Promise.all([
        apiFetch<ArticleCategory[]>("/v1/admin/categories", { token }),
        apiFetch<EditorialMember[]>("/v1/admin/editorial-team", { token }),
        apiFetch<ArticleListItem[]>("/v1/admin/articles", { token }),
        apiFetch<MediaAssetOption[]>("/v1/admin/media", { token }),
        articleId
          ? apiFetch<EditableArticle>(`/v1/admin/articles/${articleId}`, {
              token,
            })
          : Promise.resolve(null),
      ]);
      setCategories(categoryRows);
      setEditorialTeam(team);
      setArticleOptions(articleRows);
      setMediaAssets(mediaRows.filter((asset) => asset.contentType.startsWith("image/")));
      if (article) {
        setTitle(article.title);
        setSlug(article.slug);
        setSlugTouched(true);
        setSubtitle(article.subtitle ?? "");
        setSummary(article.summary ?? "");
        setContent(article.content ?? "");
        setImageUrl(article.imageUrl ?? "");
        setCategoryIds(article.categoryIds ?? []);
        setTagsText((article.tags ?? []).join(", "));
        setPostType(article.postType ?? "NEWS");
        setSeoTitle(article.seoTitle ?? "");
        setMetaDescription(article.metaDescription ?? "");
        setFocusKeyword(article.focusKeyword ?? "");
        setIsPillarContent(article.isPillarContent ?? false);
        setLanguage(article.language ?? "te");
        setTranslationGroupId(article.translationGroupId ?? "");
        setIsBreaking(article.isBreaking ?? false);
        setSocialTitle(article.socialTitle ?? "");
        setSocialDescription(article.socialDescription ?? "");
        setNoIndex(article.noIndex ?? false);
        setAuthorIds(article.authorIds ?? []);
        setRelatedArticleIds(article.relatedArticleIds ?? []);
        setReviewerId(
          article.assignments?.find((assignment) => assignment.role === "REVIEWER")
            ?.userId ?? "",
        );
        setAssignedEditorId(
          article.assignments?.find((assignment) => assignment.role === "EDITOR")
            ?.userId ?? "",
        );
        setStatus(article.status);
        const scheduledDate = article.scheduledAt
          ? new Date(article.scheduledAt)
          : null;
        setScheduledAt(
          scheduledDate && Number.isFinite(scheduledDate.getTime())
            ? new Date(
                scheduledDate.getTime() -
                  scheduledDate.getTimezoneOffset() * 60_000,
              )
                .toISOString()
                .slice(0, 16)
            : "",
        );
        const history = await apiFetch<ArticleRevision[]>(
          `/v1/admin/articles/${articleId}/revisions`,
          { token },
        );
        setRevisions(history);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load the article editor.");
    } finally {
      setLoading(false);
    }
  }, [articleId, getToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function updateTitle(value: string) {
    setTitle(value);
    if (!slugTouched) {
      setSlug(slugify(value));
    }
    if (!seoTitle) {
      setSeoTitle(value);
    }
  }

  function toggleCategory(id: string) {
    setCategoryIds((current) =>
      current.includes(id)
        ? current.filter((categoryId) => categoryId !== id)
        : [...current, id],
    );
  }

  async function handleFeaturedImageUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    setNotice(null);
    if (!ALLOWED_FEATURED_IMAGE_TYPES.has(file.type)) {
      setError("Choose a PNG, JPEG, WebP, or AVIF image.");
      return;
    }
    if (file.size === 0 || file.size > MAX_FEATURED_IMAGE_SIZE_BYTES) {
      setError("Featured image must be smaller than 5 MB.");
      return;
    }

    setUploadingFeaturedImage(true);
    try {
      const token = await getToken();
      const upload = await apiFetch<FeaturedImageUploadResponse>(
        "/v1/admin/articles/featured-image-upload",
        {
          method: "POST",
          token,
          body: JSON.stringify({
            contentType: file.type,
            fileSize: file.size,
          }),
        },
      );
      const uploadResponse = await fetch(upload.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": upload.contentType },
        body: file,
      });
      if (!uploadResponse.ok) {
        throw new Error(`Image upload failed (${uploadResponse.status}).`);
      }

      setImageUrl(upload.publicUrl);
      setNotice("Featured image uploaded. Save the post to keep your changes.");
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Unable to upload featured image.",
      );
    } finally {
      setUploadingFeaturedImage(false);
    }
  }

  async function addCategory() {
    const name = newCategoryName.trim();
    if (!name) {
      setError("Category name is required.");
      return;
    }
    setAddingCategory(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      const created = await apiFetch<ArticleCategory>("/v1/admin/categories", {
        method: "POST",
        token,
        body: JSON.stringify({
          name,
          parentId: newCategoryParentId || null,
          regionLevel: newCategoryRegionLevel,
        }),
      });
      setCategories((current) =>
        [...current, created].sort((a, b) =>
          `${a.grandparentName ?? a.parentName ?? a.name}/${a.parentName ?? a.name}/${a.name}`.localeCompare(
            `${b.grandparentName ?? b.parentName ?? b.name}/${b.parentName ?? b.name}/${b.name}`,
          ),
        ),
      );
      setCategoryIds((current) => [...current, created.id]);
      setNewCategoryName("");
      setNewCategoryParentId("");
      setNewCategoryRegionLevel("GENERAL");
      setShowNewCategory(false);
    } catch (categoryError) {
      setError(
        categoryError instanceof Error
          ? categoryError.message
          : "Unable to add category.",
      );
    } finally {
      setAddingCategory(false);
    }
  }

  async function saveArticle(
    action: "DRAFT" | "REVIEW" | "PUBLISH" | "SCHEDULE",
  ): Promise<boolean> {
    if (!title.trim()) {
      setError("Post title is required.");
      return false;
    }
    if (action === "SCHEDULE" && !scheduledAt) {
      setError("Choose a date and time to schedule publication.");
      return false;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    const payload: ArticlePayload = {
      title: title.trim(),
      slug: slug.trim(),
      subtitle: subtitle.trim() || undefined,
      summary: summary.trim() || undefined,
      content: content.trim() || undefined,
      imageUrl: imageUrl.trim() || undefined,
      categoryIds,
      tags: [
        ...new Set(
          tagsText
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
        ),
      ],
      postType,
      seoTitle: seoTitle.trim() || undefined,
      metaDescription: metaDescription.trim() || undefined,
      focusKeyword: focusKeyword.trim() || undefined,
      isPillarContent,
      language,
      translationGroupId: translationGroupId.trim() || undefined,
      isBreaking,
      socialTitle: socialTitle.trim() || undefined,
      socialDescription: socialDescription.trim() || undefined,
      noIndex,
      authorIds,
      relatedArticleIds,
      assignments: [
        ...(assignedEditorId
          ? [{ userId: assignedEditorId, role: "EDITOR" as const }]
          : []),
        ...(reviewerId
          ? [{ userId: reviewerId, role: "REVIEWER" as const }]
          : []),
      ],
    };

    try {
      const token = await getToken();
      let savedArticleId = articleId;
      if (articleId) {
        await apiFetch(`/v1/admin/articles/${articleId}`, {
          method: "PATCH",
          token,
          body: JSON.stringify(payload),
        });
      } else {
        const created = await apiFetch<{
          id: string;
          translationGroupId: string;
        }>("/v1/admin/articles", {
          method: "POST",
          token,
          body: JSON.stringify(payload),
        });
        savedArticleId = created.id;
        setTranslationGroupId(created.translationGroupId);
      }

      if (action === "REVIEW" && savedArticleId) {
        await apiFetch(`/v1/admin/articles/${savedArticleId}/review`, {
          method: "POST",
          token,
        });
        setStatus("IN_REVIEW");
      } else if (action === "PUBLISH" && savedArticleId) {
        await apiFetch(`/v1/admin/articles/${savedArticleId}/publish`, {
          method: "POST",
          token,
        });
        setStatus("PUBLISHED");
      } else if (action === "SCHEDULE" && savedArticleId) {
        await apiFetch(`/v1/admin/articles/${savedArticleId}/schedule`, {
          method: "POST",
          token,
          body: JSON.stringify({
            scheduledAt: new Date(scheduledAt).toISOString(),
          }),
        });
        setStatus("SCHEDULED");
      } else if (!articleId) {
        setStatus("DRAFT");
      }
      setNotice(
        action === "PUBLISH"
          ? "Post published to this tenant’s website."
          : action === "REVIEW"
            ? "Post submitted for editorial review."
            : action === "SCHEDULE"
              ? "Post scheduled for publication."
              : "Draft saved successfully.",
      );
      if (!articleId && savedArticleId) {
        router.replace(`/admin/articles/${savedArticleId}`);
      }
      return true;
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Unable to save post.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function transitionArticle(
    action: "APPROVE" | "REJECT" | "UNPUBLISH",
  ) {
    if (!(await saveArticle("DRAFT")) || !articleId) return;
    setSaving(true);
    setError(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/admin/articles/${articleId}/${action.toLowerCase()}`, {
        method: "POST",
        token,
      });
      setStatus(action === "UNPUBLISH" || action === "REJECT" ? "DRAFT" : "APPROVED");
      setNotice(
        action === "APPROVE"
          ? "Article approved for publication."
          : action === "UNPUBLISH"
            ? "Article unpublished."
            : "Article returned to draft.",
      );
    } catch (transitionError) {
      setError(
        transitionError instanceof Error
          ? transitionError.message
          : "Unable to update article status.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function cancelArticleSchedule() {
    if (!articleId) return;
    setSaving(true);
    setError(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/admin/articles/${articleId}/schedule`, {
        method: "DELETE",
        token,
      });
      setStatus("APPROVED");
      setScheduledAt("");
      setNotice("Scheduled publication cancelled.");
    } catch (cancelError) {
      setError(
        cancelError instanceof Error
          ? cancelError.message
          : "Unable to cancel scheduled publication.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await saveArticle("DRAFT");
  }

  async function restoreRevision(revisionId: string) {
    if (!articleId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      await apiFetch(
        `/v1/admin/articles/${articleId}/revisions/${revisionId}/restore`,
        { method: "POST", token },
      );
      setNotice("Article revision restored.");
      await loadData();
    } catch (restoreError) {
      setError(
        restoreError instanceof Error
          ? restoreError.message
          : "Unable to restore the revision.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading post editor...
      </div>
    );
  }

  const filteredCategories = categories
    .filter((category) =>
      `${category.grandparentName ?? ""} ${category.parentName ?? ""} ${category.name}`
        .toLowerCase()
        .includes(categorySearch.toLowerCase()),
    )
    .filter(
      (category) => categoryTab === "ALL" || (category.articleCount ?? 0) > 0,
    )
    .sort((a, b) => {
      if (categoryTab === "USED") {
        return (b.articleCount ?? 0) - (a.articleCount ?? 0);
      }
      return `${a.grandparentName ?? a.parentName ?? a.name}/${a.parentName ?? a.name}/${a.name}`.localeCompare(
        `${b.grandparentName ?? b.parentName ?? b.name}/${b.parentName ?? b.name}/${b.name}`,
      );
    });

  return (
    <div className="-m-4 min-h-screen bg-[#f0f0f1] p-4 text-[#1d2327] sm:-m-6 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/articles"
            className="text-sm text-[#2271b1] hover:text-[#135e96]"
          >
            <ArrowLeft className="mr-1 inline size-4" />
            All Posts
          </Link>
          <h1 className="text-2xl font-normal">
            {articleId ? "Edit Post" : "Add Post"}
          </h1>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm">
            Screen Options
          </Button>
          <Button type="button" variant="outline" size="sm">
            Help
          </Button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-4 border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          className="mb-4 border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {notice}
        </div>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_342px]"
      >
        <div className="min-w-0 space-y-3">
          <Input
            aria-label="Add title"
            value={title}
            onChange={(event) => updateTitle(event.target.value)}
            placeholder="Add title"
            maxLength={200}
            required
            className="h-[66px] rounded-none border-[#c3c4c7] bg-white px-4 text-2xl shadow-none placeholder:text-2xl placeholder:font-medium placeholder:text-slate-500 focus-visible:border-blue-500 focus-visible:ring-1"
          />

          <div className="border border-[#c3c4c7] bg-[#f6f7f7] px-4 py-3 text-sm">
            <p className="mb-2">
              <strong className="mr-2">Permalink:</strong>
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[#2271b1] hover:underline"
              >
                {publicUrl}
              </a>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-600">{`${tenantOrigin}/articles/`}</span>
              <Input
                aria-label="Post URL slug"
                value={slug}
                onChange={(event) => {
                  setSlugTouched(true);
                  setSlug(slugify(event.target.value));
                }}
                maxLength={160}
                className="h-10 max-w-md rounded-sm border-[#c3c4c7] bg-white"
              />
              {slugTouched ? (
                <button
                  type="button"
                  className="text-[#2271b1] underline"
                  onClick={() => setSlugTouched(false)}
                >
                  Reset
                </button>
              ) : null}
            </div>
          </div>

          <Input
            aria-label="Subtitle"
            value={subtitle}
            onChange={(event) => setSubtitle(event.target.value)}
            placeholder="Sub title (optional)"
            maxLength={240}
            className="h-12 rounded-none border-[#c3c4c7] bg-white px-4 text-base shadow-none placeholder:text-slate-500"
          />

          <div className="space-y-2">
            <Label htmlFor="post-summary">Excerpt / summary</Label>
            <textarea
              id="post-summary"
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              placeholder="A short summary shown in story previews (optional)"
              maxLength={10000}
              rows={3}
              className="w-full rounded-none border border-[#c3c4c7] bg-white px-4 py-3 text-sm shadow-none placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          <div className={PANEL_CLASS}>
            <div className="border-b border-[#c3c4c7] p-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  document.getElementById("featured-image-url")?.focus()
                }
              >
                <ImageIcon className="mr-1.5 size-4" />
                Add Media
              </Button>
            </div>
            <RichTextEditor
              key={articleId ?? "new-article"}
              content={content}
              onChange={setContent}
              placeholder="Write your post..."
              className="border-0"
            />
          </div>

          <section className={PANEL_CLASS}>
            <div className={PANEL_HEADING_CLASS}>
              <span>Post Settings</span>
              <ChevronDown className="size-4 text-slate-500" />
            </div>
            <div className="grid gap-4 p-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="post-type">Post Type</Label>
                <select
                  id="post-type"
                  value={postType}
                  onChange={(event) => setPostType(event.target.value)}
                  className="h-10 w-full rounded-sm border border-[#c3c4c7] bg-white px-3 text-sm"
                >
                  <option value="NEWS">News</option>
                  <option value="ARTICLE">Article</option>
                  <option value="OPINION">Opinion</option>
                  <option value="FEATURE">Feature</option>
                </select>
                <p className="text-xs text-slate-500">
                  Content type is stored with this tenant’s post.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="primary-category">Primary Category</Label>
                <select
                  id="primary-category"
                  value={categoryIds[0] ?? ""}
                  onChange={(event) => {
                    const selectedId = event.target.value;
                    setCategoryIds((current) => [
                      ...(selectedId ? [selectedId] : []),
                      ...current.filter((id) => id !== selectedId),
                    ]);
                  }}
                  className="h-10 w-full rounded-sm border border-[#c3c4c7] bg-white px-3 text-sm"
                >
                  <option value="">— Select a Category —</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {[category.grandparentName, category.parentName, category.name]
                        .filter(Boolean)
                        .join(" › ")}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-slate-500">
                  The first selected category is the primary category.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="post-tags">Tags</Label>
                <Input
                  id="post-tags"
                  value={tagsText}
                  onChange={(event) => setTagsText(event.target.value)}
                  placeholder="Separate tags with commas"
                  className="rounded-sm"
                />
                <p className="text-xs text-slate-500">
                  Separate tags with commas.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="article-language">Language</Label>
                <select
                  id="article-language"
                  value={language}
                  onChange={(event) =>
                    setLanguage(event.target.value as "te" | "en")
                  }
                  className="h-10 w-full rounded-sm border border-[#c3c4c7] bg-white px-3 text-sm"
                >
                  <option value="te">Telugu</option>
                  <option value="en">English</option>
                </select>
                <Label htmlFor="translation-group">Translation group ID</Label>
                <Input
                  id="translation-group"
                  value={translationGroupId}
                  onChange={(event) => setTranslationGroupId(event.target.value)}
                  maxLength={64}
                  placeholder="Create a matching Telugu/English article pair"
                />
              </div>
              <div className="space-y-2">
                <Label>Contributors</Label>
                <div className="max-h-32 space-y-1 overflow-y-auto rounded border border-slate-200 p-2">
                  {editorialTeam.map((member) => (
                    <label
                      key={member.id}
                      className="flex items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={authorIds.includes(member.id)}
                        onChange={(event) =>
                          setAuthorIds((current) =>
                            event.target.checked
                              ? [...current, member.id]
                              : current.filter((id) => id !== member.id),
                          )
                        }
                      />
                      {member.name || "Unnamed member"}
                      <span className="text-xs text-slate-500">
                        {member.role.toLowerCase()}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="assigned-editor">Assigned editor</Label>
                <select
                  id="assigned-editor"
                  value={assignedEditorId}
                  onChange={(event) => setAssignedEditorId(event.target.value)}
                  className="h-10 w-full rounded-sm border border-[#c3c4c7] bg-white px-3 text-sm"
                >
                  <option value="">No editor assigned</option>
                  {editorialTeam.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name || member.id}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="article-reviewer">Editorial reviewer</Label>
                <select
                  id="article-reviewer"
                  value={reviewerId}
                  onChange={(event) => setReviewerId(event.target.value)}
                  className="h-10 w-full rounded-sm border border-[#c3c4c7] bg-white px-3 text-sm"
                >
                  <option value="">No reviewer assigned</option>
                  {editorialTeam.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name || member.id}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="related-articles">Related stories</Label>
                <select
                  id="related-articles"
                  multiple
                  value={relatedArticleIds}
                  onChange={(event) =>
                    setRelatedArticleIds(
                      Array.from(event.currentTarget.selectedOptions, (option) =>
                        option.value,
                      ),
                    )
                  }
                  className="min-h-28 w-full rounded-sm border border-[#c3c4c7] bg-white px-3 py-2 text-sm"
                >
                  {articleOptions
                    .filter((article) => article.id !== articleId)
                    .map((article) => (
                      <option key={article.id} value={article.id}>
                        {article.title}
                      </option>
                    ))}
                </select>
                <p className="text-xs text-slate-500">
                  Hold Ctrl or Command to select multiple stories.
                </p>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={isBreaking}
                  onChange={(event) => setIsBreaking(event.target.checked)}
                />
                Mark as breaking news
              </label>
            </div>
          </section>

          <section className={PANEL_CLASS}>
            <div className={PANEL_HEADING_CLASS}>
              <span>SEO Settings</span>
              <ChevronDown className="size-4 text-slate-500" />
            </div>
            <div className="p-4">
              <div className="mb-4 flex gap-5 border-b border-slate-200 text-xs">
                {["General", "Advanced", "Schema", "Social"].map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setSeoTab(tab)}
                    className={`border-b-2 px-1 pb-2 ${seoTab === tab ? "border-[#2271b1] font-semibold text-[#2271b1]" : "border-transparent text-slate-600"}`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              {seoTab === "General" ? (
                <>
                  <div className="mb-4 border border-slate-200 bg-slate-50 p-3 text-sm">
                    <p className="font-medium text-blue-800">
                      {seoTitle || title || "Post Title"}
                    </p>
                    <p className="mt-1 text-xs text-emerald-700">{publicUrl}</p>
                    <p className="mt-1 text-xs text-slate-600">
                      {metaDescription ||
                        "Write a meta description for search engines."}
                    </p>
                  </div>
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="seo-title">SEO Title</Label>
                      <Input
                        id="seo-title"
                        value={seoTitle}
                        onChange={(event) => setSeoTitle(event.target.value)}
                        maxLength={200}
                        placeholder="Search result title"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="meta-description">Meta Description</Label>
                      <textarea
                        id="meta-description"
                        value={metaDescription}
                        onChange={(event) =>
                          setMetaDescription(event.target.value)
                        }
                        maxLength={500}
                        rows={3}
                        className="w-full rounded-sm border border-[#c3c4c7] bg-white px-3 py-2 text-sm"
                        placeholder="Write a concise description for search engines."
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="focus-keyword">Focus Keyword</Label>
                      <Input
                        id="focus-keyword"
                        value={focusKeyword}
                        onChange={(event) =>
                          setFocusKeyword(event.target.value)
                        }
                        placeholder="Example: local news"
                      />
                      <p className="text-xs text-slate-500">
                        Use a 2–4 word phrase.
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={isPillarContent}
                        onChange={(event) =>
                          setIsPillarContent(event.target.checked)
                        }
                      />
                      This post is Pillar Content
                    </label>
                    <SeoScore
                      title={seoTitle || title}
                      summary={metaDescription}
                      keyword={focusKeyword}
                      content={content}
                      slug={slug}
                    />
                  </div>
                </>
              ) : (
                <div className="grid gap-3 text-sm md:grid-cols-2">
                  <p className="text-slate-600">
                    {seoTab === "Advanced"
                      ? "Indexing and canonical settings"
                      : seoTab === "Schema"
                        ? "Structured data type"
                        : "Social title and description"}
                  </p>
                  {seoTab === "Advanced" ? (
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={!noIndex}
                        onChange={(event) => setNoIndex(!event.target.checked)}
                      />
                      Allow search engines to index this post
                    </label>
                  ) : seoTab === "Schema" ? (
                    <span className="font-medium">NewsArticle</span>
                  ) : (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="social-title">Social title</Label>
                        <Input
                          id="social-title"
                          value={socialTitle}
                          onChange={(event) =>
                            setSocialTitle(event.target.value)
                          }
                          maxLength={200}
                          placeholder={seoTitle || title}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="social-description">
                          Social description
                        </Label>
                        <textarea
                          id="social-description"
                          value={socialDescription}
                          onChange={(event) =>
                            setSocialDescription(event.target.value)
                          }
                          maxLength={500}
                          rows={3}
                          className="w-full rounded-sm border border-[#c3c4c7] bg-white px-3 py-2 text-sm"
                          placeholder={metaDescription}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>

        <aside className="space-y-4">
          <section className={PANEL_CLASS}>
            <div className={PANEL_HEADING_CLASS}>
              <span>Categories</span>
              <ChevronDown className="size-4 text-slate-500" />
            </div>
            <div className="p-3">
              <div className="mb-3 flex gap-4 border-b border-slate-200 text-sm">
                <button
                  type="button"
                  onClick={() => setCategoryTab("ALL")}
                  className={`border-b-2 px-1 pb-2 ${categoryTab === "ALL" ? "border-[#2271b1] font-medium text-[#2271b1]" : "border-transparent text-slate-500"}`}
                >
                  All Categories
                </button>
                <button
                  type="button"
                  onClick={() => setCategoryTab("USED")}
                  className={`border-b-2 px-1 pb-2 ${categoryTab === "USED" ? "border-[#2271b1] font-medium text-[#2271b1]" : "border-transparent text-slate-500"}`}
                >
                  Most Used
                </button>
              </div>
              <div className="mb-2 flex items-center gap-2 border-b border-slate-100 pb-2">
                <Search className="size-4 text-slate-400" />
                <input
                  aria-label="Search categories"
                  value={categorySearch}
                  onChange={(event) => setCategorySearch(event.target.value)}
                  placeholder="Search categories"
                  className="w-full border-0 bg-transparent text-sm outline-none"
                />
              </div>
              <div className="max-h-52 space-y-2 overflow-y-auto py-1 text-sm">
                {filteredCategories.length ? (
                  filteredCategories.map((category) => (
                    <label
                      key={category.id}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="checkbox"
                        checked={categoryIds.includes(category.id)}
                        onChange={() => toggleCategory(category.id)}
                      />
                      <span>
                        {category.grandparentName ? (
                          <span className="text-slate-500">
                            {category.grandparentName} ›{" "}
                          </span>
                        ) : null}
                        {category.parentName ? (
                          <span className="text-slate-500">
                            {category.parentName} ›{" "}
                          </span>
                        ) : null}
                        {category.name}
                      </span>
                    </label>
                  ))
                ) : (
                  <p className="py-2 text-xs text-slate-500">
                    No tenant categories yet.
                  </p>
                )}
              </div>
              {showNewCategory ? (
                <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                  <Label htmlFor="new-category" className="text-xs">
                    New category name
                  </Label>
                  <Input
                    id="new-category"
                    value={newCategoryName}
                    onChange={(event) => setNewCategoryName(event.target.value)}
                    maxLength={80}
                    className="h-8 rounded-sm"
                    autoFocus
                  />
                  <Label htmlFor="new-category-parent" className="text-xs">
                    Parent category
                  </Label>
                  <select
                    id="new-category-parent"
                    aria-label="Parent category for new category"
                    value={newCategoryParentId}
                    onChange={(event) => {
                      setNewCategoryParentId(event.target.value)
                      const parent = categories.find(
                        (category) => category.id === event.target.value,
                      );
                      setNewCategoryRegionLevel(
                        parent?.regionLevel === "DISTRICT"
                          ? "MANDAL"
                          : parent?.regionLevel === "MANDAL"
                            ? "VILLAGE"
                            : "GENERAL",
                      );
                    }}
                    className="h-9 w-full rounded-sm border border-[#c3c4c7] bg-white px-2 text-sm"
                  >
                    <option value="">None — main category</option>
                    {categories
                      .filter(
                        (category) =>
                          category.regionLevel !== "VILLAGE",
                      )
                      .map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                  </select>
                  <Label htmlFor="new-category-region" className="text-xs">
                    Regional level
                  </Label>
                  <select
                    id="new-category-region"
                    value={newCategoryRegionLevel}
                    onChange={(event) =>
                      setNewCategoryRegionLevel(
                        event.target.value as ArticleCategory["regionLevel"],
                      )
                    }
                    className="h-9 w-full rounded-sm border border-[#c3c4c7] bg-white px-2 text-sm"
                  >
                    <option value="GENERAL">General category</option>
                    <option value="DISTRICT">District</option>
                    <option value="MANDAL">Mandal</option>
                    <option value="VILLAGE">Village</option>
                  </select>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={addingCategory}
                      onClick={() => void addCategory()}
                    >
                      {addingCategory ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Check className="size-3" />
                      )}
                      Add
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowNewCategory(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowNewCategory(true)}
                  className="mt-3 flex items-center gap-1 text-sm text-[#2271b1] hover:underline"
                >
                  <Plus className="size-3.5" />
                  Add Category
                </button>
              )}
            </div>
          </section>

          <section className={PANEL_CLASS}>
            <div className={PANEL_HEADING_CLASS}>
              <span>Publish</span>
              <ChevronDown className="size-4 text-slate-500" />
            </div>
            <div className="space-y-3 p-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => void saveArticle("DRAFT")}
                >
                  Save Draft
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    window.open("/", "_blank", "noopener,noreferrer")
                  }
                >
                  Preview
                </Button>
              </div>
              <div className="border-t border-slate-200 pt-3">
                <p>
                  <span className="text-slate-500">Status:</span>{" "}
                  <strong>
                    {status.replace(/_/g, " ")}
                  </strong>
                </p>
                <p className="mt-2">
                  <span className="text-slate-500">Visibility:</span>{" "}
                  <strong>Public</strong>{" "}
                  <button type="button" className="ml-1 text-[#2271b1]">
                    Edit
                  </button>
                </p>
                <p className="mt-2">
                  <span className="text-slate-500">Breaking news:</span>{" "}
                  <strong>{isBreaking ? "Yes" : "No"}</strong>
                </p>
              </div>
              {status === "DRAFT" ? (
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveArticle("REVIEW")}
                  className="w-full bg-[#2271b1] text-white hover:bg-[#135e96]"
                >
                  {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                  Submit for review
                </Button>
              ) : null}
              {status === "IN_REVIEW" ? (
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={() => void transitionArticle("REJECT")}
                  >
                    Return to draft
                  </Button>
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => void transitionArticle("APPROVE")}
                    className="bg-[#2271b1] text-white hover:bg-[#135e96]"
                  >
                    Approve
                  </Button>
                </div>
              ) : null}
              {status === "APPROVED" ? (
                <>
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => void saveArticle("PUBLISH")}
                    className="w-full bg-[#2271b1] text-white hover:bg-[#135e96]"
                  >
                    Publish now
                  </Button>
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <Label htmlFor="scheduled-at">Schedule publication</Label>
                    <Input
                      id="scheduled-at"
                      type="datetime-local"
                      value={scheduledAt}
                      onChange={(event) => setScheduledAt(event.target.value)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saving || !scheduledAt}
                      onClick={() => void saveArticle("SCHEDULE")}
                      className="w-full"
                    >
                      Schedule
                    </Button>
                  </div>
                </>
              ) : null}
              {status === "SCHEDULED" ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => void cancelArticleSchedule()}
                  className="w-full"
                >
                  Cancel scheduled publish
                </Button>
              ) : null}
              {status === "PUBLISHED" ? (
                <>
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => void saveArticle("DRAFT")}
                    className="w-full bg-[#2271b1] text-white hover:bg-[#135e96]"
                  >
                    Update published article
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={() => void transitionArticle("UNPUBLISH")}
                    className="w-full"
                  >
                    Unpublish
                  </Button>
                </>
              ) : null}
              <p className="text-center text-xs text-slate-500">
                Published posts appear only on {tenantDomain}.
              </p>
            </div>
          </section>

          {articleId && revisions.length ? (
            <section className={PANEL_CLASS}>
              <div className={PANEL_HEADING_CLASS}>
                <span>Article revisions</span>
                <ChevronDown className="size-4 text-slate-500" />
              </div>
              <div className="max-h-64 space-y-3 overflow-y-auto p-3">
                {revisions.map((revision) => (
                  <div
                    key={revision.id}
                    className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 last:border-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {revision.title || "Untitled revision"}
                      </p>
                      <p className="text-xs text-slate-500">
                        {new Date(revision.createdAt).toLocaleString()}
                        {revision.createdByName
                          ? ` · ${revision.createdByName}`
                          : ""}
                      </p>
                      <p className="text-xs text-slate-500">
                        {revision.status || "Draft"}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={() => void restoreRevision(revision.id)}
                    >
                      Restore
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section className={PANEL_CLASS}>
            <div className={PANEL_HEADING_CLASS}>
              <span>Featured image</span>
              <ChevronDown className="size-4 text-slate-500" />
            </div>
            <div className="space-y-3 p-3">
              <Input
                ref={featuredImageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif"
                disabled={uploadingFeaturedImage}
                className="hidden"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  void handleFeaturedImageUpload(file);
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={uploadingFeaturedImage}
                onClick={() => featuredImageInputRef.current?.click()}
                className="w-full"
              >
                {uploadingFeaturedImage ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <Upload className="mr-2 size-4" />
                )}
                {uploadingFeaturedImage ? "Uploading image..." : "Upload image"}
              </Button>
              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imageUrl}
                  alt="Featured image preview"
                  className="h-36 w-full border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-28 items-center justify-center border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                  No image selected
                </div>
              )}
              {mediaAssets.length ? (
                <div className="space-y-1.5">
                  <Label htmlFor="media-library-selection" className="text-xs">
                    Choose from media library
                  </Label>
                  <select
                    id="media-library-selection"
                    value={imageUrl}
                    onChange={(event) => setImageUrl(event.target.value)}
                    className="h-9 w-full rounded-sm border border-[#c3c4c7] bg-white px-2 text-sm"
                  >
                    <option value="">Select an image</option>
                    {mediaAssets.map((asset) => (
                      <option key={asset.id} value={asset.publicUrl}>
                        {asset.altText || asset.fileName}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="featured-image-url" className="text-xs">
                  Image URL
                </Label>
                <Input
                  id="featured-image-url"
                  type="url"
                  value={imageUrl}
                  onChange={(event) => setImageUrl(event.target.value)}
                  maxLength={2048}
                  placeholder="https://..."
                  className="h-8 rounded-sm"
                />
              </div>
              <p className="text-xs text-slate-500">
                PNG, JPEG, WebP, or AVIF · max 5 MB. You can also use a public
                image URL. Recommended: 1280 × 720 px (16:9).
              </p>
            </div>
          </section>

          <Link
            href="/"
            target="_blank"
            className="flex items-center justify-end gap-1 text-sm text-[#2271b1] hover:underline"
          >
            View tenant website <ExternalLink className="size-3.5" />
          </Link>
          <Link
            href="/admin/articles"
            className="flex items-center justify-end gap-1 text-sm text-[#2271b1] hover:underline"
          >
            <ArrowLeft className="size-3.5" /> Back to all posts
          </Link>
        </aside>
      </form>
    </div>
  );
}
