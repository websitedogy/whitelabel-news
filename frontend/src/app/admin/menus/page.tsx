"use client";

import { useEffect, useState } from "react";
import { Loader2, Menu as MenuIcon, Plus, Save, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface MenuItem { id: string; label: string; url: string; target: "_self" | "_blank"; }

export default function TenantAdminMenusPage() {
  const { getToken } = useAuth();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getToken();
        const result = await apiFetch<{ menus: MenuItem[] }>("/v1/admin/website-config", { token });
        if (active) setItems(result.menus ?? []);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load menus.");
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
        body: JSON.stringify({ menus: items }),
      });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save menu.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div><h1 className="text-2xl font-semibold">Website Menus</h1><p className="text-sm text-muted-foreground">Manage tenant navigation links.</p></div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => setItems((current) => [...current, { id: `menu-${Date.now()}`, label: "", url: "/", target: "_self" }])}>
            <Plus className="mr-2 size-4" />Add Link
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving || loading}>{saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}Save</Button>
        </div>
      </div>
      {error ? <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
      {loading ? <Card><CardContent className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading menus...</CardContent></Card> : (
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><MenuIcon className="size-4" />Primary Menu</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {items.map((item) => (
              <div key={item.id} className="grid gap-2 rounded-lg border p-3 md:grid-cols-[1fr_1fr_150px_auto] md:items-center">
                <Input value={item.label} placeholder="Menu label" onChange={(event) => setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, label: event.target.value } : entry))} />
                <Input value={item.url} placeholder="/news" onChange={(event) => setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, url: event.target.value } : entry))} />
                <select value={item.target} onChange={(event) => setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, target: event.target.value as "_self" | "_blank" } : entry))} className="h-9 rounded-md border px-3 text-sm">
                  <option value="_self">Same tab</option><option value="_blank">New tab</option>
                </select>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}><Trash2 className="size-4 text-destructive" /></Button>
              </div>
            ))}
            {items.length === 0 ? <p className="text-sm text-muted-foreground">No menu links configured.</p> : null}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
