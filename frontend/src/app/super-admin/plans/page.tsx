"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/native-auth";
import { Edit3, Layers, Loader2, PlusCircle, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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

interface PlanRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  monthlyPrice: number;
  annualPrice: number;
  currency: string;
  maxEditors: number;
  maxStorageMb: number;
  maxArticles: number | null;
  mediaUploadLimitMb: number;
  customDomainSupport: boolean;
  pageBuilderLevel: "BASIC" | "ADVANCED";
  analyticsLevel: "BASIC" | "ADVANCED";
  customBrandingEnabled: boolean;
  features: string[];
  allowedAddonIds?: string[];
  allowedThemeIds?: string[];
  allowedAdPlacements?: string[];
  status: "ACTIVE" | "INACTIVE";
  _count: { subscriptions: number };
}

interface AddonOption {
  id: string;
  name: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
}

interface SubscriberInfo {
  id: string;
  status: string;
  billingCycle: string;
  tenant: { id: string; name: string; slug: string; status: string };
}

export default function SuperAdminPlansPage() {
  const { getToken } = useAuth();
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [availableAddons, setAvailableAddons] = useState<AddonOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [monthlyPrice, setMonthlyPrice] = useState("4999");
  const [annualPrice, setAnnualPrice] = useState("49990");
  const [maxEditors, setMaxEditors] = useState("15");
  const [maxStorageMb, setMaxStorageMb] = useState("20480");
  const [maxArticles, setMaxArticles] = useState("5000");
  const [mediaUploadLimitMb, setMediaUploadLimitMb] = useState("25");
  const [customDomainSupport, setCustomDomainSupport] = useState(false);
  const [pageBuilderLevel, setPageBuilderLevel] = useState<
    "BASIC" | "ADVANCED"
  >("BASIC");
  const [analyticsLevel, setAnalyticsLevel] = useState<"BASIC" | "ADVANCED">(
    "BASIC",
  );
  const [customBrandingEnabled, setCustomBrandingEnabled] = useState(false);
  const [featuresText, setFeaturesText] = useState(
    "Custom domain, Editorial review, Priority support",
  );
  const [allowedAddonIds, setAllowedAddonIds] = useState<string[]>([]);
  const [allowedThemeIds, setAllowedThemeIds] = useState<string[]>(["modern"]);
  const [allowedAdPlacements, setAllowedAdPlacements] = useState<string[]>([]);

  const [editingPlan, setEditingPlan] = useState<PlanRow | null>(null);
  const [subscribersModal, setSubscribersModal] = useState<{
    planName: string;
    rows: SubscriberInfo[];
  } | null>(null);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const [rows, addons] = await Promise.all([
        apiFetch<PlanRow[]>("/v1/super-admin/plans", { token }),
        apiFetch<AddonOption[]>("/v1/super-admin/addons", { token }),
      ]);
      setPlans(rows);
      setAvailableAddons(addons);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load plans.");
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  async function handleSubmitPlan(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    const features = featuresText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const token = await getToken();
      if (editingPlan) {
        await apiFetch(`/v1/super-admin/plans/${editingPlan.id}`, {
          method: "PATCH",
          token,
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || undefined,
            monthlyPrice: Number(monthlyPrice),
            annualPrice: Number(annualPrice),
            maxEditors: Number(maxEditors),
            maxStorageMb: Number(maxStorageMb),
            maxArticles: maxArticles.trim() ? Number(maxArticles) : null,
            mediaUploadLimitMb: Number(mediaUploadLimitMb),
            customDomainSupport,
            pageBuilderLevel,
            analyticsLevel,
            customBrandingEnabled,
            features,
            allowedAddonIds,
            allowedThemeIds,
            allowedAdPlacements,
          }),
        });
        setSuccess(`Plan "${name.trim()}" updated.`);
        setEditingPlan(null);
      } else {
        await apiFetch("/v1/super-admin/plans", {
          method: "POST",
          token,
          body: JSON.stringify({
            name: name.trim(),
            slug: slug.trim().toLowerCase(),
            description: description.trim() || undefined,
            monthlyPrice: Number(monthlyPrice),
            annualPrice: Number(annualPrice),
            maxEditors: Number(maxEditors),
            maxStorageMb: Number(maxStorageMb),
            maxArticles: maxArticles.trim() ? Number(maxArticles) : null,
            mediaUploadLimitMb: Number(mediaUploadLimitMb),
            customDomainSupport,
            pageBuilderLevel,
            analyticsLevel,
            customBrandingEnabled,
            features,
            allowedAddonIds,
            allowedThemeIds,
            allowedAdPlacements,
          }),
        });
        setSuccess(`Plan "${name.trim()}" created.`);
      }
      setName("");
      setSlug("");
      setDescription("");
      setAllowedThemeIds(["modern"]);
      setAllowedAddonIds([]);
      setAllowedAdPlacements([]);
      setCustomDomainSupport(false);
      setPageBuilderLevel("BASIC");
      setAnalyticsLevel("BASIC");
      setCustomBrandingEnabled(false);
      await loadPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save plan.");
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(p: PlanRow) {
    setEditingPlan(p);
    setName(p.name);
    setSlug(p.slug);
    setDescription(p.description ?? "");
    setMonthlyPrice(String(p.monthlyPrice));
    setAnnualPrice(String(p.annualPrice));
    setMaxEditors(String(p.maxEditors));
    setMaxStorageMb(String(p.maxStorageMb));
    setMaxArticles(p.maxArticles ? String(p.maxArticles) : "");
    setMediaUploadLimitMb(String(p.mediaUploadLimitMb));
    setCustomDomainSupport(p.customDomainSupport);
    setPageBuilderLevel(p.pageBuilderLevel);
    setAnalyticsLevel(p.analyticsLevel);
    setCustomBrandingEnabled(p.customBrandingEnabled);
    setFeaturesText(p.features.join(", "));
    setAllowedAddonIds(
      (p.allowedAddonIds ?? []).filter((id) =>
        availableAddons.some((addon) => addon.id === id && addon.status === "APPROVED"),
      ),
    );
    setAllowedThemeIds(p.allowedThemeIds ?? ["modern"]);
    setAllowedAdPlacements(p.allowedAdPlacements ?? []);
  }

  async function handleToggleStatus(p: PlanRow) {
    setError(null);
    setSuccess(null);
    const nextStatus = p.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      const token = await getToken();
      await apiFetch(`/v1/super-admin/plans/${p.id}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ status: nextStatus }),
      });
      setSuccess(`Plan "${p.name}" is now ${nextStatus}.`);
      await loadPlans();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to toggle plan status.",
      );
    }
  }

  async function handleViewSubscribers(p: PlanRow) {
    try {
      const token = await getToken();
      const res = await apiFetch<{ subscriptions: SubscriberInfo[] }>(
        `/v1/super-admin/plans/${p.id}/subscribers`,
        { token },
      );
      setSubscribersModal({ planName: p.name, rows: res.subscriptions });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load subscribers.",
      );
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
          Subscription Plans
        </h1>
        <p className="text-sm text-muted-foreground">
          Configure pricing tiers, editor limits, R2 storage quotas, and custom domain eligibility.
        </p>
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
          <CardTitle className="flex items-center gap-2 text-base">
            <PlusCircle className="size-4 text-[#2563EB]" />
            {editingPlan ? `Edit Plan: ${editingPlan.name}` : "Create SaaS Plan"}
          </CardTitle>
          <CardDescription>
            Editing a plan does not silently alter snapshotted limits on existing tenant subscriptions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleSubmitPlan}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="space-y-1.5">
              <Label>Plan Name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Growth Desk"
                required
              />
            </div>
            {!editingPlan ? (
              <div className="space-y-1.5">
                <Label>Plan Slug</Label>
                <Input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="growth-desk"
                  required
                />
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label>Monthly Price (INR)</Label>
              <Input
                type="number"
                min={0}
                value={monthlyPrice}
                onChange={(e) => setMonthlyPrice(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Annual Price (INR)</Label>
              <Input
                type="number"
                min={0}
                value={annualPrice}
                onChange={(e) => setAnnualPrice(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Max Editors</Label>
              <Input
                type="number"
                min={1}
                value={maxEditors}
                onChange={(e) => setMaxEditors(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Max Storage (MB)</Label>
              <Input
                type="number"
                min={100}
                value={maxStorageMb}
                onChange={(e) => setMaxStorageMb(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Max Articles (blank = unlimited)</Label>
              <Input
                type="number"
                min={1}
                value={maxArticles}
                onChange={(e) => setMaxArticles(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Media Upload Limit (MB)</Label>
              <Input
                type="number"
                min={1}
                value={mediaUploadLimitMb}
                onChange={(e) => setMediaUploadLimitMb(e.target.value)}
                required
              />
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input
                type="checkbox"
                checked={customDomainSupport}
                onChange={(event) =>
                  setCustomDomainSupport(event.target.checked)
                }
              />
              Custom domain support
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="block">Page builder</span>
              <select
                value={pageBuilderLevel}
                onChange={(event) =>
                  setPageBuilderLevel(
                    event.target.value as "BASIC" | "ADVANCED",
                  )
                }
                className="w-full rounded-md border bg-background px-3 py-2"
              >
                <option value="BASIC">Basic</option>
                <option value="ADVANCED">Advanced</option>
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="block">Analytics</span>
              <select
                value={analyticsLevel}
                onChange={(event) =>
                  setAnalyticsLevel(
                    event.target.value as "BASIC" | "ADVANCED",
                  )
                }
                className="w-full rounded-md border bg-background px-3 py-2"
              >
                <option value="BASIC">Basic</option>
                <option value="ADVANCED">Advanced</option>
              </select>
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input
                type="checkbox"
                checked={customBrandingEnabled}
                onChange={(event) =>
                  setCustomBrandingEnabled(event.target.checked)
                }
              />
              Custom branding
            </label>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Description</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tier summary..."
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Features (comma separated)</Label>
              <Input
                value={featuresText}
                onChange={(e) => setFeaturesText(e.target.value)}
              />
            </div>
            <fieldset className="space-y-2 sm:col-span-3">
              <Label>Approved addons available on this plan</Label>
              <div className="grid gap-2 md:grid-cols-3">
                {availableAddons.map((addon) => (
                  <label
                    key={addon.id}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                  >
                    <span>{addon.name}</span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      {addon.status}
                      <input
                        type="checkbox"
                        checked={allowedAddonIds.includes(addon.id)}
                        disabled={addon.status !== "APPROVED"}
                        onChange={(event) =>
                          setAllowedAddonIds((current) =>
                            event.target.checked
                              ? [...current, addon.id]
                              : current.filter((id) => id !== addon.id),
                          )
                        }
                      />
                    </span>
                  </label>
                ))}
              </div>
              {availableAddons.length === 0 ? <p className="text-sm text-muted-foreground">No built-in addons are registered.</p> : null}
            </fieldset>
            <fieldset className="space-y-2 sm:col-span-3">
              <Label>Allowed themes</Label>
              <div className="grid gap-2 md:grid-cols-3">
                {[
                  ["modern", "Modern Newsroom"],
                  ["classic", "Classic Press"],
                  ["magazine", "Magazine"],
                ].map(([id, name]) => (
                  <label
                    key={id}
                    className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={allowedThemeIds.includes(id)}
                      onChange={(event) =>
                        setAllowedThemeIds((current) =>
                          event.target.checked
                            ? [...current, id]
                            : current.filter((themeId) => themeId !== id),
                        )
                      }
                    />
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="space-y-2 sm:col-span-3">
              <Label>Allowed advertisement placements</Label>
              <div className="grid gap-2 md:grid-cols-4">
                {[
                  ["header", "Header"],
                  ["below-navigation", "Below navigation"],
                  ["homepage-banner", "Homepage banner"],
                  ["sidebar", "Sidebar"],
                  ["in-article", "In article"],
                  ["between-articles", "Between articles"],
                  ["footer", "Footer"],
                  ["mobile", "Mobile"],
                ].map(([id, label]) => (
                  <label
                    key={id}
                    className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={allowedAdPlacements.includes(id)}
                      onChange={(event) =>
                        setAllowedAdPlacements((current) =>
                          event.target.checked
                            ? [...current, id]
                            : current.filter((placement) => placement !== id),
                        )
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex items-end gap-2 sm:col-span-3">
              <Button
                type="submit"
                disabled={submitting}
                className="bg-[#2563EB] text-white hover:bg-blue-700"
              >
                {submitting
                  ? "Saving..."
                  : editingPlan
                    ? "Save Plan Changes"
                    : "Create Plan"}
              </Button>
              {editingPlan ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingPlan(null)}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-[#2563EB]" />
            Loading plans...
          </div>
        ) : (
          plans.map((p) => (
            <Card
              key={p.id}
              className="flex flex-col justify-between border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Layers className="size-4 text-[#2563EB]" />
                    {p.name}
                  </CardTitle>
                  <Badge
                    className={
                      p.status === "ACTIVE"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-slate-200 text-slate-700"
                    }
                  >
                    {p.status}
                  </Badge>
                </div>
                <CardDescription>{p.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div>
                  <p className="text-xl font-bold text-[#0F172A] dark:text-white">
                    ₹{p.monthlyPrice.toLocaleString()}
                    <span className="text-xs font-normal text-muted-foreground">
                      /mo
                    </span>
                  </p>
                  <p className="text-muted-foreground">
                    ₹{p.annualPrice.toLocaleString()}/year
                  </p>
                </div>
                <div className="space-y-1 text-muted-foreground">
                  <p>Max Editors: {p.maxEditors}</p>
                  <p>Storage Quota: {p.maxStorageMb} MB</p>
                  <p>Max Articles: {p.maxArticles ?? "Unlimited"}</p>
                  <p>Subscribers: {p._count.subscriptions}</p>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(p.allowedThemeIds ?? ["modern"]).map((themeId) => (
                    <Badge
                      key={themeId}
                      className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {themeId}
                    </Badge>
                  ))}
                </div>
                <p className="text-muted-foreground">
                  Ad placements: {p.allowedAdPlacements?.length ?? 0}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => startEdit(p)}
                  >
                    <Edit3 className="mr-1 size-3" />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleViewSubscribers(p)}
                  >
                    <Users className="mr-1 size-3" />
                    Subscribers
                  </Button>
                  <Button
                    size="sm"
                    variant={p.status === "ACTIVE" ? "destructive" : "default"}
                    onClick={() => void handleToggleStatus(p)}
                  >
                    {p.status === "ACTIVE" ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {subscribersModal ? (
        <Card className="border-blue-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              Subscribers for {subscribersModal.planName} ({subscribersModal.rows.length})
            </CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSubscribersModal(null)}
            >
              Close
            </Button>
          </CardHeader>
          <CardContent>
            {subscribersModal.rows.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No tenants currently subscribed to this plan.
              </p>
            ) : (
              <div className="divide-y divide-border text-xs">
                {subscribersModal.rows.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between py-2"
                  >
                    <span>
                      <strong>{s.tenant.name}</strong> ({s.billingCycle})
                    </span>
                    <Badge variant="outline">{s.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
