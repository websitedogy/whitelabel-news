"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/native-auth";
import { FilePlus2, FileText, Loader2, Lock } from "lucide-react";
import { useWorkspaceContext } from "@/components/dashboard/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";
import { hasAnyPermission, hasPermission } from "@/lib/auth-routing";

interface EditorArticleRow {
  id: string;
  title: string;
  slug: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  authorId: string | null;
  updatedAt: string;
  author?: { id: string; name: string | null; email: string } | null;
}

export default function EditorArticlesPage() {
  const { getToken } = useAuth();
  const { session } = useWorkspaceContext();
  const perms = session.permissions;

  const canView = hasPermission(perms, "articles.view");
  const canCreate = hasPermission(perms, "articles.create");
  const canEditAll = hasPermission(perms, "articles.edit_all");
  const canEditOwn = hasPermission(perms, "articles.edit_own");
  const canReview = hasPermission(perms, "articles.review");
  const canApprove = hasPermission(perms, "articles.approve");
  const canReject = hasPermission(perms, "articles.reject");
  const canPublish = hasPermission(perms, "articles.publish");
  const canDeleteAll = hasPermission(perms, "articles.delete_all");
  const canDeleteOwn = hasPermission(perms, "articles.delete_own");

  const [articles, setArticles] = useState<EditorArticleRow[]>([]);
  const [loading, setLoading] = useState(canView);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadArticles = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const token = await getToken();
      const rows = await apiFetch<EditorArticleRow[]>("/v1/editor/articles", {
        token,
      });
      setArticles(rows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load tenant articles.",
      );
    } finally {
      setLoading(false);
    }
  }, [canView, getToken]);

  useEffect(() => {
    void loadArticles();
  }, [loadArticles]);

  async function runAction(articleId: string, action: "review" | "approve" | "reject" | "publish") {
    setBusyId(articleId);
    setError(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/editor/articles/${articleId}/${action}`, {
        method: "POST",
        token,
      });
      await loadArticles();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to ${action} article.`,
      );
    } finally {
      setBusyId(null);
    }
  }

  async function runDelete(articleId: string) {
    setBusyId(articleId);
    setError(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/editor/articles/${articleId}`, {
        method: "DELETE",
        token,
      });
      await loadArticles();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete article.");
    } finally {
      setBusyId(null);
    }
  }

  if (!canView) {
    return (
      <Card className="border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="size-4 text-amber-600" />
            Permission Required: articles.view
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          You do not currently hold the <code>articles.view</code> permission in this workspace.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Articles</h1>
          <p className="text-sm text-muted-foreground">
            Available actions reflect your exact assigned backend permissions.
          </p>
        </div>
        {canCreate ? (
          <Link href="/editor/articles/create">
            <Button className="bg-blue-600 text-white hover:bg-blue-700">
              <FilePlus2 className="mr-1.5 size-4" />
              Create Article
            </Button>
          </Link>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileText className="size-4 text-blue-600" />
            Tenant Articles ({articles.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-blue-600" />
              Loading tenant articles...
            </div>
          ) : articles.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No articles in this tenant yet.
            </p>
          ) : (
            <div className="divide-y divide-border text-sm">
              {articles.map((article) => {
                const isOwn = article.authorId === session.user.id;
                const mayEdit = canEditAll || (canEditOwn && isOwn);
                const mayDelete = canDeleteAll || (canDeleteOwn && isOwn);
                const hasAnyAction = hasAnyPermission(perms, [
                  "articles.review",
                  "articles.approve",
                  "articles.reject",
                  "articles.publish",
                ]);

                return (
                  <div
                    key={article.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <Link
                        href={`/editor/articles/${article.id}`}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        {article.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        Author: {article.author?.email ?? "Unassigned"} ·{" "}
                        <Badge variant="outline" className="ml-1 text-[10px]">
                          {article.status}
                        </Badge>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {mayEdit ? (
                        <Link href={`/editor/articles/${article.id}`}>
                          <Button size="sm" variant="outline">
                            Edit
                          </Button>
                        </Link>
                      ) : null}
                      {hasAnyAction && canReview ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === article.id}
                          onClick={() => void runAction(article.id, "review")}
                        >
                          Review
                        </Button>
                      ) : null}
                      {canApprove ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === article.id}
                          onClick={() => void runAction(article.id, "approve")}
                        >
                          Approve
                        </Button>
                      ) : null}
                      {canReject ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === article.id}
                          onClick={() => void runAction(article.id, "reject")}
                        >
                          Reject
                        </Button>
                      ) : null}
                      {canPublish ? (
                        <Button
                          size="sm"
                          className="bg-blue-600 text-white hover:bg-blue-700"
                          disabled={busyId === article.id}
                          onClick={() => void runAction(article.id, "publish")}
                        >
                          Publish
                        </Button>
                      ) : null}
                      {mayDelete ? (
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={busyId === article.id}
                          onClick={() => void runDelete(article.id)}
                        >
                          Delete
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
