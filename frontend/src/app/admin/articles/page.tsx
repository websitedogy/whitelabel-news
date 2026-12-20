"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/native-auth";
import {
  ArrowUpDown,
  ExternalLink,
  FilePlus2,
  Loader2,
  Search,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";

interface ArticleRow {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  status:
    | "DRAFT"
    | "IN_REVIEW"
    | "APPROVED"
    | "SCHEDULED"
    | "PUBLISHED"
    | "ARCHIVED";
  publishedAt: string | null;
  updatedAt: string;
  seoTitle: string | null;
  metaDescription: string | null;
  focusKeyword: string | null;
  author?: { name: string | null; email: string } | null;
  authors?: Array<{ id: string; name: string | null }>;
  categories: Array<{
    id: string;
    name: string;
    slug: string;
    parentId: string | null;
    parentName: string | null;
  }>;
  tags: string[];
}

type StatusFilter = "ALL" | ArticleRow["status"];

function seoScore(article: ArticleRow): number {
  const checks = [
    Boolean(article.seoTitle),
    Boolean(article.metaDescription),
    Boolean(article.focusKeyword),
    Boolean(
      article.focusKeyword &&
      article.seoTitle
        ?.toLowerCase()
        .includes(article.focusKeyword.toLowerCase()),
    ),
    Boolean(
      article.focusKeyword &&
      article.slug.includes(
        article.focusKeyword.toLowerCase().replace(/\s+/g, "-"),
      ),
    ),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export default function TenantAdminArticlesPage() {
  const { getToken } = useAuth();
  const [articles, setArticles] = useState<ArticleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("ALL");

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const rows = await apiFetch<ArticleRow[]>("/v1/admin/articles", {
        token,
      });
      setArticles(rows);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load tenant posts.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadArticles();
  }, [loadArticles]);

  const categories = useMemo(
    () =>
      [
        ...new Map(
          articles
            .flatMap((article) => article.categories ?? [])
            .map((category) => [category.id, category]),
        ).values(),
      ].sort((a, b) => a.name.localeCompare(b.name)),
    [articles],
  );
  const counts = useMemo(
    () => ({
      ALL: articles.length,
      IN_REVIEW: articles.filter((article) => article.status === "IN_REVIEW").length,
      APPROVED: articles.filter((article) => article.status === "APPROVED").length,
      SCHEDULED: articles.filter((article) => article.status === "SCHEDULED").length,
      PUBLISHED: articles.filter((article) => article.status === "PUBLISHED")
        .length,
      DRAFT: articles.filter((article) => article.status === "DRAFT").length,
      ARCHIVED: articles.filter((article) => article.status === "ARCHIVED")
        .length,
    }),
    [articles],
  );
  const visibleArticles = articles.filter((article) => {
    const matchesStatus =
      statusFilter === "ALL" || article.status === statusFilter;
    const query = search.trim().toLowerCase();
    const matchesSearch =
      !query ||
      article.title.toLowerCase().includes(query) ||
      article.slug.toLowerCase().includes(query) ||
      (article.author?.name ?? "").toLowerCase().includes(query);
    const matchesCategory =
      categoryFilter === "ALL" ||
      article.categories?.some(
        (category) =>
          category.id === categoryFilter ||
          category.parentId === categoryFilter,
      );
    const created = new Date(article.updatedAt);
    const today = new Date();
    const matchesDate =
      dateFilter === "ALL" ||
      (dateFilter === "30" &&
        created >= new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000)) ||
      (dateFilter === "7" &&
        created >= new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000));
    return matchesStatus && matchesSearch && matchesCategory && matchesDate;
  });

  async function runAction(
    article: ArticleRow,
    action: "publish" | "unpublish" | "delete" | "review" | "approve" | "reject" | "cancel-schedule",
  ) {
    if (
      action === "delete" &&
      !window.confirm(`Permanently delete "${article.title}"?`)
    ) {
      return;
    }
    setBusyId(article.id);
    setError(null);
    try {
      const token = await getToken();
      if (action === "delete") {
        await apiFetch(`/v1/admin/articles/${article.id}`, {
          method: "DELETE",
          token,
        });
      } else {
        const cancelSchedule = action === "cancel-schedule";
        const actionPath = cancelSchedule ? "schedule" : action;
        await apiFetch(`/v1/admin/articles/${article.id}/${actionPath}`, {
          method: cancelSchedule ? "DELETE" : "POST",
          token,
        });
      }
      await loadArticles();
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : `Unable to ${action} post.`,
      );
    } finally {
      setBusyId(null);
    }
  }

  const tabs: Array<{ id: StatusFilter; label: string }> = [
    { id: "ALL", label: "All" },
    { id: "IN_REVIEW", label: "In review" },
    { id: "APPROVED", label: "Approved" },
    { id: "SCHEDULED", label: "Scheduled" },
    { id: "PUBLISHED", label: "Published" },
    { id: "DRAFT", label: "Drafts" },
    { id: "ARCHIVED", label: "Archived" },
  ];

  return (
    <div className="-m-4 min-h-screen bg-[#f0f0f1] p-4 text-[#1d2327] sm:-m-6 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-normal">Posts</h1>
          <Link href="/admin/articles/create">
            <Button
              variant="outline"
              size="sm"
              className="rounded-sm border-[#2271b1] text-[#2271b1]"
            >
              <FilePlus2 className="mr-1.5 size-4" />
              Add Post
            </Button>
          </Link>
        </div>
        <span className="text-sm text-slate-500">{articles.length} items</span>
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-4 border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-sm">
          {tabs.map((tab, index) => (
            <span key={tab.id} className="flex items-center gap-2">
              {index ? <span className="text-slate-400">|</span> : null}
              <button
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={
                  statusFilter === tab.id
                    ? "font-semibold text-[#1d2327]"
                    : "text-[#2271b1] hover:underline"
                }
              >
                {tab.label} ({counts[tab.id]})
              </button>
            </span>
          ))}
        </div>
        <div className="flex w-full max-w-sm gap-2">
          <Input
            aria-label="Search posts"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search posts"
            className="h-9 rounded-sm border-[#c3c4c7] bg-white"
          />
          <Button
            type="button"
            variant="outline"
            className="rounded-sm"
            onClick={() => setSearch(search.trim())}
          >
            <Search className="mr-1.5 size-4" />
            Search Posts
          </Button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select
          aria-label="Filter by date"
          value={dateFilter}
          onChange={(event) => setDateFilter(event.target.value)}
          className="h-9 rounded-sm border border-[#c3c4c7] bg-white px-2 text-sm"
        >
          <option value="ALL">All dates</option>
          <option value="30">Last 30 days</option>
          <option value="7">Last 7 days</option>
        </select>
        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(event) => setCategoryFilter(event.target.value)}
          className="h-9 min-w-44 rounded-sm border border-[#c3c4c7] bg-white px-2 text-sm"
        >
          <option value="ALL">All Categories</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-sm"
          onClick={() => {
            setStatusFilter("ALL");
            setSearch("");
            setCategoryFilter("ALL");
            setDateFilter("ALL");
          }}
        >
          Reset filters
        </Button>
      </div>

      <div className="overflow-x-auto border border-[#c3c4c7] bg-white">
        <table className="w-full min-w-[980px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#c3c4c7] bg-[#f6f7f7] text-xs font-semibold uppercase tracking-wide text-slate-600">
              <th className="w-10 px-3 py-3">
                <input aria-label="Select all posts" type="checkbox" disabled />
              </th>
              <th className="px-3 py-3">
                Title <ArrowUpDown className="ml-1 inline size-3" />
              </th>
              <th className="px-3 py-3">Author</th>
              <th className="px-3 py-3">Categories</th>
              <th className="px-3 py-3">Tags</th>
              <th className="px-3 py-3">Date</th>
              <th className="px-3 py-3">SEO</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-12 text-center text-slate-500"
                >
                  <Loader2 className="mr-2 inline size-4 animate-spin" />
                  Loading posts...
                </td>
              </tr>
            ) : visibleArticles.length ? (
              visibleArticles.map((article, index) => {
                const score = seoScore(article);
                const busy = busyId === article.id;
                return (
                  <tr
                    key={article.id}
                    className={`border-b border-slate-200 align-top hover:bg-blue-50/40 ${index % 2 ? "bg-[#f9f9f9]" : "bg-white"}`}
                  >
                    <td className="px-3 py-4">
                      <input
                        aria-label={`Select ${article.title}`}
                        type="checkbox"
                        disabled
                      />
                    </td>
                    <td className="px-3 py-4">
                      <Link
                        href={`/admin/articles/${article.id}`}
                        className="font-semibold text-[#2271b1] hover:text-[#135e96] hover:underline"
                      >
                        {article.title || "Untitled"}
                      </Link>
                      <div className="mt-1 text-xs text-slate-500">
                        {article.status.replace(/_/g, " ")}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        <Link
                          href={`/admin/articles/${article.id}`}
                          className="text-[#2271b1] hover:underline"
                        >
                          Edit
                        </Link>
                        {article.status === "PUBLISHED" ? (
                          <>
                            <Link
                              href={`/articles/${article.slug}`}
                              target="_blank"
                              className="text-[#2271b1] hover:underline"
                            >
                              View
                            </Link>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(article, "unpublish")
                              }
                              className="text-[#2271b1] hover:underline"
                            >
                              Unpublish
                            </button>
                          </>
                        ) : article.status === "DRAFT" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runAction(article, "review")}
                            className="text-[#2271b1] hover:underline"
                          >
                            Submit for review
                          </button>
                        ) : article.status === "IN_REVIEW" ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void runAction(article, "approve")}
                              className="text-[#2271b1] hover:underline"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void runAction(article, "reject")}
                              className="text-[#2271b1] hover:underline"
                            >
                              Return to draft
                            </button>
                          </>
                        ) : article.status === "APPROVED" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runAction(article, "publish")}
                            className="text-[#2271b1] hover:underline"
                          >
                            Publish
                          </button>
                        ) : article.status === "SCHEDULED" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runAction(article, "cancel-schedule")}
                            className="text-[#2271b1] hover:underline"
                          >
                            Cancel schedule
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runAction(article, "delete")}
                          className="text-red-600 hover:underline"
                        >
                          <Trash2 className="mr-0.5 inline size-3" />
                          Delete
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-4 text-[#2271b1]">
                      {article.authors?.length
                        ? article.authors.map((author) => author.name).filter(Boolean).join(", ")
                        : article.author?.name || article.author?.email || "—"}
                    </td>
                    <td className="px-3 py-4">
                      {article.categories?.length
                        ? article.categories.map((category) => (
                            <span
                              key={category.id}
                              className="mr-1 inline-block text-[#2271b1]"
                            >
                              {category.name}
                            </span>
                          ))
                        : "—"}
                    </td>
                    <td className="px-3 py-4 text-slate-600">
                      {article.tags?.length ? article.tags.join(", ") : "—"}
                    </td>
                    <td className="px-3 py-4">
                      <span
                        className={
                          article.status === "PUBLISHED"
                            ? "text-emerald-700"
                            : "text-slate-600"
                        }
                      >
                        {article.status === "PUBLISHED"
                          ? "Published"
                          : "Last Modified"}
                      </span>
                      <p className="mt-1 text-xs text-slate-500">
                        {new Date(
                          article.publishedAt ?? article.updatedAt,
                        ).toLocaleString()}
                      </p>
                    </td>
                    <td className="px-3 py-4">
                      <Badge
                        variant="outline"
                        className={
                          score >= 60
                            ? "border-emerald-300 text-emerald-700"
                            : "border-red-300 text-red-700"
                        }
                      >
                        {score} / 100
                      </Badge>
                      <p className="mt-1 text-xs text-slate-500">
                        {article.focusKeyword
                          ? `Keyword: ${article.focusKeyword}`
                          : "Keyword: Not Set"}
                      </p>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-12 text-center text-slate-500"
                >
                  No posts match these filters.{" "}
                  <Link
                    href="/admin/articles/create"
                    className="text-[#2271b1] hover:underline"
                  >
                    Add a post
                  </Link>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex justify-end">
        <Link
          href="/"
          target="_blank"
          className="flex items-center gap-1 text-sm text-[#2271b1] hover:underline"
        >
          View tenant website <ExternalLink className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}
