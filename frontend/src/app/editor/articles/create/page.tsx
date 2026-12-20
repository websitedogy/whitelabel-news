"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/native-auth";
import { ArrowLeft, FilePlus2, Lock } from "lucide-react";
import { useWorkspaceContext } from "@/components/dashboard/workspace-context";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";
import { hasPermission } from "@/lib/auth-routing";

export default function EditorCreateArticlePage() {
  const router = useRouter();
  const { getToken } = useAuth();
  const { session } = useWorkspaceContext();
  const canCreate = hasPermission(session.permissions, "articles.create");

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canCreate) {
    return (
      <Card className="border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="size-4 text-amber-600" />
            Permission Required: articles.create
          </CardTitle>
          <CardDescription>
            Your current role permissions do not allow creating articles.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const token = await getToken();
      await apiFetch("/v1/editor/articles", {
        method: "POST",
        token,
        body: JSON.stringify({
          title: title.trim(),
          slug: slug.trim() || undefined,
        }),
      });
      router.push("/editor/articles");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create article draft.",
      );
    } finally {
      setSubmitting(false);
    }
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
        <h1 className="text-2xl font-semibold tracking-tight">Create Draft</h1>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FilePlus2 className="size-4 text-blue-600" />
            New Tenant Article Draft
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4 max-w-lg">
            <div className="space-y-1.5">
              <Label htmlFor="art-title">Title</Label>
              <Input
                id="art-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Breaking News Headline"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="art-slug">Slug (optional)</Label>
              <Input
                id="art-slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="breaking-news-headline"
              />
            </div>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-blue-600 text-white hover:bg-blue-700"
            >
              {submitting ? "Creating..." : "Create Draft"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
