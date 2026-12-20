"use client";

import { useEffect, useState } from "react";
import { Globe, Loader2, Save } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface SeoSettings {
  title: string;
  description: string;
  socialImageUrl: string;
  robots: "index,follow" | "noindex,nofollow";
  sitemapEnabled: boolean;
  twitterHandle: string;
  newsSitemapEnabled: boolean;
  newsPublicationName: string;
}

export default function TenantAdminSeoPage() {
  const { getToken } = useAuth();
  const [canonicalBaseUrl, setCanonicalBaseUrl] = useState<string | null>(null);
  const [settings, setSettings] = useState<SeoSettings>({
    title: "",
    description: "",
    socialImageUrl: "",
    robots: "index,follow",
    sitemapEnabled: true,
    twitterHandle: "",
    newsSitemapEnabled: false,
    newsPublicationName: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getToken();
        const result = await apiFetch<{
          seo: Record<string, unknown>;
          canonicalBaseUrl?: string | null;
        }>(
          "/v1/admin/website-config",
          { token },
        );
        if (active) {
          setCanonicalBaseUrl(result.canonicalBaseUrl ?? null);
          setSettings({
            title: String(result.seo.title ?? ""),
            description: String(result.seo.description ?? ""),
            socialImageUrl: String(result.seo.socialImageUrl ?? ""),
            robots: result.seo.robots === "noindex,nofollow"
              ? "noindex,nofollow"
              : "index,follow",
            sitemapEnabled: result.seo.sitemapEnabled !== false,
            twitterHandle: String(result.seo.twitterHandle ?? ""),
            newsSitemapEnabled: result.seo.newsSitemapEnabled === true,
            newsPublicationName: String(result.seo.newsPublicationName ?? ""),
          });
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load SEO settings.");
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
        body: JSON.stringify({ seo: settings }),
      });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save SEO settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div><h1 className="text-2xl font-semibold">SEO Governance</h1><p className="text-sm text-muted-foreground">Control tenant search and social metadata.</p></div>
        <Button type="button" onClick={() => void save()} disabled={saving || loading || (settings.newsSitemapEnabled && !settings.newsPublicationName.trim())}>
          {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}Save
        </Button>
      </div>
      {error ? <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
      {loading ? (
        <Card><CardContent className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading SEO settings...</CardContent></Card>
      ) : (
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Globe className="size-4 text-blue-600" />Public Search Metadata</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
              Canonical domain: {canonicalBaseUrl ?? "No verified primary domain selected"}. Change it under Domain Management; article canonicals follow /articles/slug.
            </p>
            <label className="grid gap-2 text-sm font-medium">Homepage title<Input value={settings.title} maxLength={70} onChange={(event) => setSettings((current) => ({ ...current, title: event.target.value }))} /></label>
            <label className="grid gap-2 text-sm font-medium">Meta description<textarea value={settings.description} maxLength={160} onChange={(event) => setSettings((current) => ({ ...current, description: event.target.value }))} rows={4} className="rounded-md border px-3 py-2 text-sm" /></label>
            <label className="grid gap-2 text-sm font-medium">Social image URL (HTTPS)<Input type="url" value={settings.socialImageUrl} onChange={(event) => setSettings((current) => ({ ...current, socialImageUrl: event.target.value }))} /></label>
            <label className="grid gap-2 text-sm font-medium">Search index behavior<select value={settings.robots} onChange={(event) => setSettings((current) => ({ ...current, robots: event.target.value as SeoSettings["robots"] }))} className="h-10 rounded-md border px-3 text-sm"><option value="index,follow">Index and follow</option><option value="noindex,nofollow">No index / no follow</option></select></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.sitemapEnabled} onChange={(event) => setSettings((current) => ({ ...current, sitemapEnabled: event.target.checked }))} />Generate sitemap</label>
            <label className="grid gap-2 text-sm font-medium">X/Twitter username<Input value={settings.twitterHandle} maxLength={16} placeholder="@publisher" onChange={(event) => setSettings((current) => ({ ...current, twitterHandle: event.target.value }))} /></label>
            <div className="space-y-3 rounded-lg border p-4">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.newsSitemapEnabled} onChange={(event) => setSettings((current) => ({ ...current, newsSitemapEnabled: event.target.checked }))} />Publish Google News sitemap (recent 48 hours)</label>
              {settings.newsSitemapEnabled ? (
                <label className="grid gap-2 text-sm font-medium">Google News publication name<Input value={settings.newsPublicationName} maxLength={100} required={settings.newsSitemapEnabled} onChange={(event) => setSettings((current) => ({ ...current, newsPublicationName: event.target.value }))} /></label>
              ) : null}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
