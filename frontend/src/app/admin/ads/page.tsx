"use client";

import { useEffect, useState } from "react";
import { Loader2, Megaphone, Plus, Save, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface AdSlot { id: string; name: string; placement: "header" | "sidebar" | "article" | "footer"; imageUrl: string; linkUrl: string; enabled: boolean; }

export default function TenantAdminAdsPage() {
  const { getToken } = useAuth();
  const [slots, setSlots] = useState<AdSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getToken();
        const result = await apiFetch<{ ads: AdSlot[] }>("/v1/admin/website-config", { token });
        if (active) setSlots(result.ads ?? []);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load ads.");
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
      await apiFetch("/v1/admin/website-config", { method: "PUT", token, body: JSON.stringify({ ads: slots }) });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save ads.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div><h1 className="text-2xl font-semibold">Ad Slots</h1><p className="text-sm text-muted-foreground">Configure tenant advertisement placements.</p></div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => setSlots((current) => [...current, { id: `ad-${Date.now()}`, name: "", placement: "sidebar", imageUrl: "", linkUrl: "", enabled: true }])}><Plus className="mr-2 size-4" />Add Slot</Button>
          <Button type="button" onClick={() => void save()} disabled={saving || loading}>{saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}Save</Button>
        </div>
      </div>
      {error ? <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
      {loading ? <Card><CardContent className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading ad slots...</CardContent></Card> : (
        <div className="grid gap-4">
          {slots.map((slot) => (
            <Card key={slot.id}>
              <CardHeader><CardTitle className="flex items-center justify-between text-base"><span className="flex items-center gap-2"><Megaphone className="size-4" />{slot.name || "Untitled ad slot"}</span><Button type="button" variant="ghost" size="icon-sm" onClick={() => setSlots((current) => current.filter((item) => item.id !== slot.id))}><Trash2 className="size-4 text-destructive" /></Button></CardTitle></CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                <Input value={slot.name} placeholder="Slot name" onChange={(event) => setSlots((current) => current.map((item) => item.id === slot.id ? { ...item, name: event.target.value } : item))} />
                <select value={slot.placement} onChange={(event) => setSlots((current) => current.map((item) => item.id === slot.id ? { ...item, placement: event.target.value as AdSlot["placement"] } : item))} className="h-9 rounded-md border px-3 text-sm">
                  <option value="header">Header</option><option value="sidebar">Sidebar</option><option value="article">Article</option><option value="footer">Footer</option>
                </select>
                <Input value={slot.imageUrl} placeholder="Image URL" onChange={(event) => setSlots((current) => current.map((item) => item.id === slot.id ? { ...item, imageUrl: event.target.value } : item))} />
                <Input value={slot.linkUrl} placeholder="Click URL" onChange={(event) => setSlots((current) => current.map((item) => item.id === slot.id ? { ...item, linkUrl: event.target.value } : item))} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={slot.enabled} onChange={(event) => setSlots((current) => current.map((item) => item.id === slot.id ? { ...item, enabled: event.target.checked } : item))} />Enabled</label>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
