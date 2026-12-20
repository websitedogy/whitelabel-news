"use client";

import { useEffect, useState } from "react";
import { Loader2, Puzzle, Save } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Addon { id: string; name: string; enabled: boolean; category: string; }

const AVAILABLE_ADDONS: Addon[] = [
  { id: "weather", name: "Weather widget", enabled: false, category: "Widget" },
  { id: "newsletter", name: "Newsletter signup", enabled: false, category: "Marketing" },
  { id: "poll", name: "Public polls", enabled: false, category: "Engagement" },
  { id: "video", name: "Video embed", enabled: false, category: "Media" },
  { id: "live-blog", name: "Live blog", enabled: false, category: "Publishing" },
];

export default function TenantAdminExtensionsPage() {
  const { getToken } = useAuth();
  const [addons, setAddons] = useState<Addon[]>(AVAILABLE_ADDONS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getToken();
        const result = await apiFetch<{ addons: Addon[] }>("/v1/admin/website-config", { token });
        if (active && result.addons?.length) {
          setAddons(AVAILABLE_ADDONS.map((addon) => ({ ...addon, enabled: result.addons.some((item) => item.id === addon.id && item.enabled) })));
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load extensions.");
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
      await apiFetch("/v1/admin/website-config", { method: "PUT", token, body: JSON.stringify({ addons }) });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save extensions.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div><h1 className="text-2xl font-semibold">Extensions & Addons</h1><p className="text-sm text-muted-foreground">Enable approved tenant website capabilities.</p></div>
        <Button type="button" onClick={() => void save()} disabled={saving || loading}>{saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}Save</Button>
      </div>
      {error ? <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
      {loading ? <Card><CardContent className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading addons...</CardContent></Card> : (
        <div className="grid gap-4 md:grid-cols-2">
          {addons.map((addon) => (
            <Card key={addon.id}>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Puzzle className="size-4 text-blue-600" />{addon.name}</CardTitle></CardHeader>
              <CardContent className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">{addon.category}</span>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={addon.enabled} onChange={(event) => setAddons((current) => current.map((item) => item.id === addon.id ? { ...item, enabled: event.target.checked } : item))} />Enabled</label>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
