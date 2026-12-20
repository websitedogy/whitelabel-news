"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/lib/native-auth";
import { ArrowLeft, Building2, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";

interface TenantDetailResponse {
  tenant: {
    id: string;
    name: string;
    slug: string;
    organizationName: string | null;
    primaryDomain: string | null;
    customDomain: string | null;
    contactEmail: string | null;
    status: string;
    createdAt: string;
    _count: { articles: number; memberships: number; invitations: number };
  };
  admins: Array<{
    id: string;
    role: string;
    status: string;
    user: { id: string; email: string; name: string | null };
  }>;
  editorsCount: number;
  activeEditorsCount: number;
  currentSubscription: {
    id: string;
    status: string;
    billingCycle: string;
    effectiveMaxEditors: number;
    effectiveMaxStorageMb: number;
    plan: { name: string };
  } | null;
  latestStorage: { usedBytes: number; objectCount: number; recordedAt: string } | null;
  domains: Array<{
    id: string;
    domain: string;
    status: string;
    verificationStatus: string;
    sslStatus: string;
  }>;
  payments: Array<{
    id: string;
    amount: number;
    currency: string;
    status: string;
    createdAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    targetType: string;
    createdAt: string;
    actorUser?: { email: string } | null;
  }>;
}

interface TenantOnboardingResponse {
  progress: Array<{
    key: string;
    label: string;
    status: "COMPLETED" | "PENDING" | "NOT_REQUIRED";
    completedAt?: string;
  }>;
  invitations: Array<{
    id: string;
    email: string;
    fullName: string | null;
    status: string;
    expiresAt: string;
    createdAt: string;
  }>;
  history: Array<{
    id: string;
    action: string;
    targetType: string;
    createdAt: string;
    metadata: unknown;
  }>;
}

interface TenantAdPolicy {
  planAllowedPlacements: string[];
  tenantAllowedPlacements: string[] | null;
  effectivePlacements: string[];
}

const AD_PLACEMENTS = [
  ["header", "Header"],
  ["below-navigation", "Below navigation"],
  ["homepage-banner", "Homepage banner"],
  ["sidebar", "Sidebar"],
  ["in-article", "In article"],
  ["between-articles", "Between articles"],
  ["footer", "Footer"],
  ["mobile", "Mobile"],
] as const;

export default function SuperAdminTenantDetailPage() {
  const params = useParams<{ id: string }>();
  const { getToken } = useAuth();
  const [data, setData] = useState<TenantDetailResponse | null>(null);
  const [onboarding, setOnboarding] =
    useState<TenantOnboardingResponse | null>(null);
  const [adPolicy, setAdPolicy] = useState<TenantAdPolicy | null>(null);
  const [adPolicySelection, setAdPolicySelection] = useState<string[]>([]);
  const [savingAdPolicy, setSavingAdPolicy] = useState(false);
  const [adPolicyMessage, setAdPolicyMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const token = await getToken();
        const [res, onboardingRes, adPolicyRes] = await Promise.all([
          apiFetch<TenantDetailResponse>(
            `/v1/super-admin/tenants/${params.id}`,
            { token },
          ),
          apiFetch<TenantOnboardingResponse>(
            `/v1/super-admin/tenants/${params.id}/onboarding`,
            { token },
          ),
          apiFetch<TenantAdPolicy>(
            `/v1/super-admin/tenants/${params.id}/ad-policy`,
            { token },
          ),
        ]);
        if (!cancelled) {
          setData(res);
          setOnboarding(onboardingRes);
          setAdPolicy(adPolicyRes);
          setAdPolicySelection(adPolicyRes.effectivePlacements);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load tenant detail.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [getToken, params.id]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-[#2563EB]" />
        Loading tenant dossier...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
        {error || "Tenant not found."}
      </div>
    );
  }

  const t = data.tenant;

  async function saveAdPolicy() {
    setSavingAdPolicy(true);
    setAdPolicyMessage(null);
    try {
      const token = await getToken();
      const updated = await apiFetch<TenantAdPolicy>(
        `/v1/super-admin/tenants/${params.id}/ad-policy`,
        {
          method: "PATCH",
          token,
          body: JSON.stringify({ allowedPlacements: adPolicySelection }),
        },
      );
      setAdPolicy(updated);
      setAdPolicySelection(updated.effectivePlacements);
      setAdPolicyMessage("Advertisement restrictions saved.");
    } catch (err) {
      setAdPolicyMessage(
        err instanceof Error ? err.message : "Failed to save restrictions.",
      );
    } finally {
      setSavingAdPolicy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/super-admin/tenants">
            <Button variant="outline" size="sm">
              <ArrowLeft className="mr-1.5 size-4" />
              Tenants
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{t.name}</h1>
              <Badge>{t.status}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {t.organizationName || t.slug} · Created{" "}
              {new Date(t.createdAt).toLocaleDateString()}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/super-admin/tenants/${t.id}/domains`}>
            <Button variant="outline" size="sm">Domain Setup</Button>
          </Link>
          <Link href={`/super-admin/tenants/${t.id}/admins`}>
            <Button size="sm">Tenant Admins</Button>
          </Link>
        </div>
      </div>

      {onboarding ? (
        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader>
            <CardTitle className="text-base">Onboarding progress</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {onboarding.progress.map((step) => (
                <li key={step.key} className="rounded-md border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span>{step.label}</span>
                    <Badge
                      variant={step.status === "COMPLETED" ? "default" : "outline"}
                      className={
                        step.status === "COMPLETED"
                          ? "bg-emerald-600 text-white"
                          : step.status === "NOT_REQUIRED"
                            ? "text-muted-foreground"
                            : "border-amber-500 text-amber-700"
                      }
                    >
                      {step.status.replace("_", " ")}
                    </Badge>
                  </div>
                  {step.completedAt ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(step.completedAt).toLocaleString()}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="text-base">Advertisement restrictions</CardTitle>
          <p className="text-sm text-muted-foreground">
            Restrict placements below the plan allowance. These settings cannot
            grant placements the subscription plan does not include.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {AD_PLACEMENTS.map(([id, label]) => {
              const planAllows =
                adPolicy?.planAllowedPlacements.includes(id) ?? false;
              return (
                <label
                  key={id}
                  className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    disabled={!planAllows}
                    checked={adPolicySelection.includes(id)}
                    onChange={(event) =>
                      setAdPolicySelection((current) =>
                        event.target.checked
                          ? [...current, id]
                          : current.filter((placement) => placement !== id),
                      )
                    }
                  />
                  {label}
                  {!planAllows ? (
                    <span className="ml-auto text-xs text-muted-foreground">
                      Not in plan
                    </span>
                  ) : null}
                </label>
              );
            })}
          </div>
          <div className="flex items-center gap-3">
            <Button
              onClick={() => void saveAdPolicy()}
              disabled={savingAdPolicy || !adPolicy}
            >
              {savingAdPolicy ? "Saving..." : "Save restrictions"}
            </Button>
            {adPolicyMessage ? (
              <span className="text-sm text-muted-foreground">
                {adPolicyMessage}
              </span>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Subscription Plan
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-bold">
              {data.currentSubscription?.plan.name ?? "Unassigned"}
            </p>
            <p className="text-xs text-muted-foreground">
              {data.currentSubscription
                ? `${data.currentSubscription.status} · ${data.currentSubscription.billingCycle}`
                : "Assign via Subscriptions"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Editors / Quota
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-bold">
              {data.activeEditorsCount} /{" "}
              {data.currentSubscription?.effectiveMaxEditors ?? "-"}
            </p>
            <p className="text-xs text-muted-foreground">
              {data.editorsCount} total editor memberships
            </p>
          </CardContent>
        </Card>

        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Storage Usage
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-bold">
              {data.latestStorage
                ? `${(data.latestStorage.usedBytes / (1024 * 1024)).toFixed(2)} MB`
                : "No R2 scan"}
            </p>
            <p className="text-xs text-muted-foreground">
              Quota:{" "}
              {data.currentSubscription?.effectiveMaxStorageMb ?? 5120} MB
            </p>
          </CardContent>
        </Card>

        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Articles Count
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-bold">{t._count.articles}</p>
            <p className="text-xs text-muted-foreground">
              Primary: {t.customDomain || t.primaryDomain || "—"}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="size-4 text-[#2563EB]" />
              Organization & Admins
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-muted-foreground">Slug:</span>{" "}
                <strong>{t.slug}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Contact Email:</span>{" "}
                <strong>{t.contactEmail || "-"}</strong>
              </div>
              {t.customDomain || t.primaryDomain ? (
                <div className="col-span-2">
                  <span className="text-muted-foreground">Tenant Login URL:</span>{" "}
                  <a
                    href={`${typeof window !== "undefined" ? window.location.protocol : "https:"}//${t.customDomain || t.primaryDomain}${typeof window !== "undefined" && window.location.port ? `:${window.location.port}` : ""}/login`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono font-medium text-[#2563EB] underline-offset-4 hover:underline"
                  >
                    {(t.customDomain || t.primaryDomain) + "/login"}
                  </a>
                </div>
              ) : null}
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                Tenant Admins ({data.admins.length})
              </p>
              {data.admins.length === 0 ? (
                <p className="text-xs text-muted-foreground">No admins yet.</p>
              ) : (
                <div className="divide-y divide-border">
                  {data.admins.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium">{a.user.name || a.user.email}</p>
                        <p className="text-muted-foreground">{a.user.email}</p>
                      </div>
                      <Badge variant="outline">{a.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader>
            <CardTitle className="text-base">
              Registered Domains ({data.domains.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.domains.length === 0 ? (
              <p className="text-xs text-muted-foreground">No domains configured.</p>
            ) : (
              <div className="divide-y divide-border text-xs">
                {data.domains.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between py-2"
                  >
                    <div>
                      <p className="font-mono font-medium">{d.domain}</p>
                      <p className="text-muted-foreground">
                        Custom domain · SSL: {d.sslStatus}
                      </p>
                    </div>
                    <Badge variant="outline">{d.verificationStatus}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="text-base">Onboarding History</CardTitle>
        </CardHeader>
        <CardContent>
          {(onboarding?.history.length ?? 0) === 0 ? (
            <p className="text-xs text-muted-foreground">No recorded activity.</p>
          ) : (
            <div className="divide-y divide-border text-xs">
              {onboarding?.history.map((act) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between py-2"
                >
                  <div>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {act.action}
                    </Badge>
                    <span className="ml-2 text-muted-foreground">{act.targetType}</span>
                  </div>
                  <span className="text-muted-foreground">
                    {new Date(act.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
