"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/lib/native-auth";
import { ArrowLeft, Loader2, Save } from "lucide-react";
import { useWorkspaceContext } from "@/components/dashboard/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";
import { hasPermission } from "@/lib/auth-routing";

interface ArticleDetail {
  id: string;
  title: string;
  slug: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  authorId: string | null;
}

export default function EditorArticleDetailPage() {
  const params = useParams<{ id: string }>();
  const articleId = params.id;
  const { getToken } = useAuth();
  const { session } = useWorkspaceContext();
  const perms = session.permissions;

  const [article, setArticle] = useState<ArticleDetail | null>(null);
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadArticle = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const data = await apiFetch<ArticleDetail>(
        `/v1/editor/articles/${articleId}`,
        { token },
      );
      setArticle(data);
      setTitle(data.title);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load article.");
    } finally {
      setLoading(false);
    }
  }, [articleId, getToken]);

  useEffect(() => {
    void loadArticle();
  }, [loadArticle]);

  const isOwn = article?.authorId === session.user.id;
  const canEdit =
    hasPermission(perms, "articles.edit_all") ||
    (hasPermission(perms, "articles.edit_own") && Boolean(isOwn));

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/editor/articles/${articleId}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ title: title.trim() }),
      });
      setSuccess("Article updated.");
      await loadArticle();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update article.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-blue-600" />
        Loading article...
      </div>
    );
  }

  if (!article) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
        {error || "Article not found or access denied."}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/editor/articles">
          <Button variant="outline" size="sm">
            <ArrowLeft className="mr-1.5 size-4" />
            Articles
          </Button>
        </Link>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              {article.title}
            </h1>
            <Badge>{article.status}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Slug: <code>{article.slug}</code>
          </p>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {success}
        </div>
      ) : null}

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="text-base">Article Details</CardTitle>
        </CardHeader>
        <CardContent>
          {canEdit ? (
            <form onSubmit={handleSave} className="space-y-4 max-w-lg">
              <div className="space-y-1.5">
                <Label>Title</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
              <Button
                type="submit"
                disabled={saving}
                className="bg-blue-600 text-white hover:bg-blue-700"
              >
                <Save className="mr-1.5 size-4" />
                {saving ? "Saving..." : "Save Changes"}
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              Read-only view. Editing requires <code>articles.edit_all</code> or{" "}
              <code>articles.edit_own</code> (on your own drafts).
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
