"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Megaphone, Plus, Save, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const PLACEMENTS = [
  ["header", "Header"],
  ["below-navigation", "Below navigation"],
  ["homepage-banner", "Homepage banner"],
  ["sidebar", "Sidebar"],
  ["in-article", "In article"],
  ["between-articles", "Between articles"],
  ["footer", "Footer"],
  ["mobile", "Mobile"],
] as const;

type Placement = (typeof PLACEMENTS)[number][0];
type DeviceTarget = "all" | "desktop" | "mobile";

interface AdSlot {
  id: string;
  name: string;
  placement: Placement;
  imageUrl: string;
  linkUrl: string;
  altText: string;
  enabled: boolean;
  deviceTarget: DeviceTarget;
}

interface AdReport {
  days: number;
  impressions: number;
  clicks: number;
  ctr: number;
  slots: Array<{
    slotId: string;
    placement: Placement;
    impressions: number;
    clicks: number;
    ctr: number;
  }>;
}

function normalizePlacement(placement: string): Placement | null {
  if (placement === "article") return "in-article";
  if (placement === "homepage") return "homepage-banner";
  return PLACEMENTS.some(([id]) => id === placement)
    ? (placement as Placement)
    : null;
}

export default function TenantAdminAdsPage() {
  const { getToken } = useAuth();
  const [slots, setSlots] = useState<AdSlot[]>([]);
  const [allowedPlacements, setAllowedPlacements] = useState<Placement[]>([]);
  const [report, setReport] = useState<AdReport | null>(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const loadReport = useCallback(async () => {
    try {
      const token = await getToken();
      const data = await apiFetch<AdReport>(`/v1/admin/ads/report?days=${days}`, {
        token,
      });
      setReport(data);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load ad report.",
      );
    }
  }, [days, getToken]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getToken();
        const result = await apiFetch<{
          ads: Array<Partial<AdSlot> & { id: string; placement: string }>;
          allowedAdPlacements: string[];
        }>("/v1/admin/website-config", { token });
        if (!active) return;
        const allowed = result.allowedAdPlacements
          .map(normalizePlacement)
          .filter((placement): placement is Placement => placement !== null);
        setAllowedPlacements(allowed);
        setSlots(
          (result.ads ?? [])
            .map((slot) => {
              const placement = normalizePlacement(slot.placement);
              if (!placement || !allowed.includes(placement)) return null;
              return {
                id: slot.id,
                name: slot.name ?? "",
                placement,
                imageUrl: slot.imageUrl ?? "",
                linkUrl: slot.linkUrl ?? "",
                altText: slot.altText ?? "",
                enabled: slot.enabled !== false,
                deviceTarget: slot.deviceTarget ?? "all",
              };
            })
            .filter((slot): slot is AdSlot => slot !== null),
        );
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load ads.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [getToken]);

  useEffect(() => {
    if (!loading) void loadReport();
  }, [loadReport, loading]);

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const token = await getToken();
      await apiFetch("/v1/admin/website-config", {
        method: "PUT",
        token,
        body: JSON.stringify({ ads: slots }),
      });
      setSaved(true);
      await loadReport();
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Could not save ads.",
      );
    } finally {
      setSaving(false);
    }
  }

  function updateSlot(id: string, patch: Partial<AdSlot>) {
    setSlots((current) =>
      current.map((slot) => (slot.id === id ? { ...slot, ...patch } : slot)),
    );
  }

  function addSlot() {
    const placement = allowedPlacements[0];
    if (!placement) return;
    setSlots((current) => [
      ...current,
      {
        id: `ad-${Date.now()}`,
        name: "",
        placement,
        imageUrl: "",
        linkUrl: "",
        altText: "",
        enabled: true,
        deviceTarget: "all",
      },
    ]);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Ad Management</h1>
          <p className="text-sm text-muted-foreground">
            Manage the advertisement placements enabled for your subscription.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={addSlot}
            disabled={loading || allowedPlacements.length === 0}
          >
            <Plus className="mr-2 size-4" />
            Add Ad
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving || loading}>
            {saving ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Save className="mr-2 size-4" />
            )}
            Save
          </Button>
        </div>
      </div>

      {error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">
          Advertisement settings saved.
        </p>
      ) : null}
      {!loading && allowedPlacements.length === 0 ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          No advertisement placements are enabled for your current plan.
        </p>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">Performance</CardTitle>
          <select
            aria-label="Report period"
            className="h-9 rounded-md border bg-background px-3 text-sm"
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <Metric label="Impressions" value={report?.impressions ?? 0} />
          <Metric label="Clicks" value={report?.clicks ?? 0} />
          <Metric label="Click-through rate" value={`${report?.ctr ?? 0}%`} />
        </CardContent>
      </Card>

      {loading ? (
        <Card>
          <CardContent className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading ad placements...
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {slots.map((slot) => {
            const metrics = report?.slots.find((row) => row.slotId === slot.id);
            return (
              <Card key={slot.id}>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between text-base">
                    <span className="flex items-center gap-2">
                      <Megaphone className="size-4" />
                      {slot.name || "Untitled ad"}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${slot.name || "ad"}`}
                      onClick={() =>
                        setSlots((current) =>
                          current.filter((item) => item.id !== slot.id),
                        )
                      }
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-3 md:grid-cols-2">
                  <Input
                    value={slot.name}
                    maxLength={120}
                    aria-label="Ad name"
                    placeholder="Ad name"
                    onChange={(event) =>
                      updateSlot(slot.id, { name: event.target.value })
                    }
                  />
                  <select
                    aria-label="Placement"
                    value={slot.placement}
                    onChange={(event) =>
                      updateSlot(slot.id, {
                        placement: event.target.value as Placement,
                      })
                    }
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                  >
                    {PLACEMENTS.filter(([id]) =>
                      allowedPlacements.includes(id),
                    ).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <Input
                    value={slot.imageUrl}
                    aria-label="Image URL"
                    placeholder="Image URL (HTTPS)"
                    onChange={(event) =>
                      updateSlot(slot.id, { imageUrl: event.target.value })
                    }
                  />
                  <Input
                    value={slot.linkUrl}
                    aria-label="Click URL"
                    placeholder="Destination URL (HTTPS)"
                    onChange={(event) =>
                      updateSlot(slot.id, { linkUrl: event.target.value })
                    }
                  />
                  <Input
                    value={slot.altText}
                    maxLength={300}
                    aria-label="Image alternative text"
                    placeholder="Image alternative text"
                    onChange={(event) =>
                      updateSlot(slot.id, { altText: event.target.value })
                    }
                  />
                  <select
                    aria-label="Device target"
                    value={slot.deviceTarget}
                    onChange={(event) =>
                      updateSlot(slot.id, {
                        deviceTarget: event.target.value as DeviceTarget,
                      })
                    }
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                  >
                    <option value="all">All devices</option>
                    <option value="desktop">Desktop only</option>
                    <option value="mobile">Mobile only</option>
                  </select>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={slot.enabled}
                      onChange={(event) =>
                        updateSlot(slot.id, { enabled: event.target.checked })
                      }
                    />
                    Enabled
                  </label>
                  <p className="self-center text-xs text-muted-foreground">
                    {metrics?.impressions ?? 0} impressions ·{" "}
                    {metrics?.clicks ?? 0} clicks · {metrics?.ctr ?? 0}% CTR
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}
