"use client";

import { useEffect, useState } from "react";
import { FileStack, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface WebsitePage {
  id: string;
  title: string;
  slug: string;
  status: "DRAFT" | "PUBLISHED";
  content: string;
}

interface WebsiteConfigResponse {
  pages: Array<WebsitePage & { targetType?: string }>;
}

export default function TenantAdminPagesPage() {
  const { getToken } = useAuth();
  const [pages, setPages] = useState<WebsitePage[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getToken();
        const result = await apiFetch<WebsiteConfigResponse>(
          "/v1/admin/website-config",
          { token },
        );
        if (active) setPages(
          (result.pages ?? [])
            .filter((page) => !page.targetType)
            .map((page) => ({
            id: String(page.id),
            title: String(page.title ?? ""),
            slug: String(page.slug ?? ""),
            status: page.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT",
            content: String(page.content ?? ""),
            })),
        );
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load pages.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [getToken]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const token = await getToken();
      await apiFetch("/v1/admin/website-config", {
        method: "PUT",
        token,
        body: JSON.stringify({ pages }),
      });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save pages.");
    } finally {
      setSaving(false);
    }
  }

  function addPage() {
    setPages((current) => [
      ...current,
      {
        id: `page-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        title: "",
        slug: "",
        status: "DRAFT",
        content: "",
      },
    ]);
  }

  function updatePage(id: string, patch: Partial<WebsitePage>) {
    setPages((current) =>
      current.map((page) => (page.id === id ? { ...page, ...patch } : page)),
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Website Pages</h1>
          <p className="text-sm text-muted-foreground">Create tenant static and publishing pages.</p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={addPage}>
            <Plus className="mr-2 size-4" /> Add Page
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving || loading}>
            {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}
            Save
          </Button>
        </div>
      </div>
      {error ? <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
      {loading ? (
        <Card><CardContent className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading pages...</CardContent></Card>
      ) : (
        <div className="grid gap-4">
          {pages.map((page) => (
            <Card key={page.id}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-base">
                  <span className="flex items-center gap-2"><FileStack className="size-4" />{page.title || "Untitled page"}</span>
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setPages((current) => current.filter((item) => item.id !== page.id))}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                <Input value={page.title} placeholder="Page title" onChange={(event) => updatePage(page.id, { title: event.target.value })} />
                <Input value={page.slug} placeholder="page-slug" onChange={(event) => updatePage(page.id, { slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} />
                <select value={page.status} onChange={(event) => updatePage(page.id, { status: event.target.value as WebsitePage["status"] })} className="h-9 rounded-md border px-3 text-sm">
                  <option value="DRAFT">Draft</option>
                  <option value="PUBLISHED">Published</option>
                </select>
                <textarea value={page.content} onChange={(event) => updatePage(page.id, { content: event.target.value })} rows={5} placeholder="Page content" className="rounded-md border px-3 py-2 text-sm md:col-span-2" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
