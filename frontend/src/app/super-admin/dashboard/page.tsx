"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/native-auth";
import {
  Activity,
  AlertCircle,
  Building2,
  CheckCircle2,
  CreditCard,
  FileText,
  HardDrive,
  Loader2,
  PlusCircle,
  Receipt,
  UserCog,
} from "lucide-react";
import { SimpleBarChart } from "@/components/dashboard/metrics-charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";

interface OverviewResponse {
  stats: {
    totalTenants: number;
    activeTenants: number;
    suspendedTenants: number;
    totalTenantAdmins: number;
    totalEditors: number;
    totalArticles: number;
    publishedArticles: number;
    pendingArticles: number;
    totalStorageUsedBytes: number;
    storageConfigured: boolean;
    storageHasSnapshots: boolean;
    totalSubscriptions: number;
    activeSubscriptions: number;
    mrr: number;
    totalCollectedRevenue: number;
  };
  charts: {
    tenantGrowthSeries: Array<{
      month: string;
      registrations: number;
      totalTenants: number;
    }>;
    monthlyRevenueSeries: Array<{ month: string; revenue: number }>;
    subscriptionDistribution: Array<{ status: string; count: number }>;
    tenantActivitySeries: Array<{ month: string; events: number }>;
    topStorageTenants: Array<{
      tenantId: string;
      tenantName: string;
      usedBytes: number;
      objectCount: number;
    }>;
    articleStats: {
      total: number;
      published: number;
      pending: number;
      archived: number;
    };
  };
  recentTenants: Array<{
    id: string;
    name: string;
    slug: string;
    status: string;
    primaryDomain: string | null;
    createdAt: string;
  }>;
  recentActivities: Array<{
    id: string;
    action: string;
    targetType: string;
    createdAt: string;
    tenant?: { id: string; name: string } | null;
    actorUser?: { email: string; name: string | null } | null;
  }>;
  recentPayments: Array<{
    id: string;
    amount: number;
    currency: string;
    status: string;
    createdAt: string;
    tenant: { id: string; name: string };
  }>;
  pendingActions: {
    pendingInvites: number;
    unverifiedDomains: number;
    pastDueSubscriptions: number;
  };
  systemHealthSummary: {
    status: string;
    checks: { postgres: string; redis: string; meilisearch: string };
  } | null;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export default function SuperAdminDashboardPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const token = await getToken();
        const res = await apiFetch<OverviewResponse>("/v1/super-admin/overview", {
          token,
        });
        if (!cancelled) {
          setData(res);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load overview.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-[#2563EB]" />
        Loading Platform Control Center telemetry...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
        {error || "Unable to load Super Admin overview."}
      </div>
    );
  }

  const s = data.stats;

  const kpis = [
    {
      label: "Tenants",
      value: s.totalTenants,
      sub: `${s.activeTenants} active · ${s.suspendedTenants} suspended`,
      icon: <Building2 className="size-4 text-[#2563EB]" />,
    },
    {
      label: "Admins & Editors",
      value: `${s.totalTenantAdmins} / ${s.totalEditors}`,
      sub: "Tenant Admins / Active Editors",
      icon: <UserCog className="size-4 text-[#2563EB]" />,
    },
    {
      label: "Articles",
      value: s.totalArticles,
      sub: `${s.publishedArticles} published · ${s.pendingArticles} pending`,
      icon: <FileText className="size-4 text-[#2563EB]" />,
    },
    {
      label: "Monthly Recurring Revenue",
      value: `₹${s.mrr.toLocaleString()}`,
      sub: `${s.activeSubscriptions} active / ${s.totalSubscriptions} total subs`,
      icon: <Receipt className="size-4 text-[#2563EB]" />,
    },
    {
      label: "Collected Revenue",
      value: `₹${s.totalCollectedRevenue.toLocaleString()}`,
      sub: "Verified Razorpay settlements",
      icon: <CreditCard className="size-4 text-[#2563EB]" />,
    },
    {
      label: "Total Storage Used",
      value:
        s.storageConfigured || s.storageHasSnapshots
          ? formatBytes(s.totalStorageUsedBytes)
          : "Unavailable",
      sub: s.storageConfigured
        ? "Authoritative Cloudflare R2 usage"
        : "R2 credentials unconfigured",
      icon: <HardDrive className="size-4 text-[#2563EB]" />,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
            Platform Control Center
          </h1>
          <p className="text-sm text-muted-foreground">
            Real-time multi-tenant governance, subscriptions, revenue, domains, and infrastructure health.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/super-admin/system-health">
            <Button variant="outline">System Health</Button>
          </Link>
          <Link href="/super-admin/tenants">
            <Button className="bg-[#2563EB] text-white hover:bg-blue-700">
              <PlusCircle className="mr-1.5 size-4" />
              Provision Tenant
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Summary Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((item) => (
          <Card
            key={item.label}
            className="border-blue-100 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900"
          >
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {item.label}
              </CardTitle>
              {item.icon}
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-[#0F172A] dark:text-white">
                {item.value}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{item.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Pending Actions & Health Bar */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertCircle className="size-4 text-[#2563EB]" />
              Pending Actions
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <Link
              href="/super-admin/tenant-admins"
              className="rounded-lg border border-blue-100 p-3 hover:bg-blue-50/50 dark:border-slate-800"
            >
              <p className="text-xs text-muted-foreground">Pending Invites</p>
              <p className="mt-1 text-xl font-bold text-[#0F172A] dark:text-white">
                {data.pendingActions.pendingInvites}
              </p>
            </Link>
            <Link
              href="/super-admin/domains"
              className="rounded-lg border border-blue-100 p-3 hover:bg-blue-50/50 dark:border-slate-800"
            >
              <p className="text-xs text-muted-foreground">Unverified Domains</p>
              <p className="mt-1 text-xl font-bold text-[#0F172A] dark:text-white">
                {data.pendingActions.unverifiedDomains}
              </p>
            </Link>
            <Link
              href="/super-admin/subscriptions"
              className="rounded-lg border border-blue-100 p-3 hover:bg-blue-50/50 dark:border-slate-800"
            >
              <p className="text-xs text-muted-foreground">Past Due Subs</p>
              <p className="mt-1 text-xl font-bold text-[#0F172A] dark:text-white">
                {data.pendingActions.pastDueSubscriptions}
              </p>
            </Link>
          </CardContent>
        </Card>

        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="size-4 text-emerald-600" />
              System Health Summary
            </CardTitle>
            <Link href="/super-admin/system-health">
              <Button variant="ghost" size="sm" className="text-xs text-[#2563EB]">
                Full Report
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-3">
            {data.systemHealthSummary ? (
              Object.entries(data.systemHealthSummary.checks).map(([k, v]) => (
                <div
                  key={k}
                  className="rounded-lg border border-border p-2.5 text-center"
                >
                  <p className="text-[11px] uppercase text-muted-foreground">
                    {k}
                  </p>
                  <Badge
                    className={`mt-1 ${
                      v === "up"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-red-100 text-red-800"
                    }`}
                  >
                    {v.toUpperCase()}
                  </Badge>
                </div>
              ))
            ) : (
              <p className="col-span-3 text-xs text-muted-foreground">
                Health probe unavailable.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Real Database-Backed Charts */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <SimpleBarChart
          title="Tenant Growth & Registrations"
          subtitle="Cumulative tenants and monthly new registrations"
          data={data.charts.tenantGrowthSeries.map((pt) => ({
            label: pt.month,
            value: pt.totalTenants,
            secondary: `+${pt.registrations} new`,
          }))}
        />

        <SimpleBarChart
          title="Monthly Revenue"
          subtitle="Verified succeeded payments per month"
          data={data.charts.monthlyRevenueSeries.map((pt) => ({
            label: pt.month,
            value: pt.revenue,
          }))}
          valueFormatter={(v) => `₹${v.toLocaleString()}`}
          barColorClass="bg-emerald-600"
        />

        <SimpleBarChart
          title="Subscription Distribution"
          subtitle="Live tenant subscriptions by status"
          data={data.charts.subscriptionDistribution.map((pt) => ({
            label: pt.status,
            value: pt.count,
          }))}
          emptyMessage="No subscriptions assigned yet."
        />

        <SimpleBarChart
          title="Tenant & Platform Activity"
          subtitle="Recorded audit events over last 6 months"
          data={data.charts.tenantActivitySeries.map((pt) => ({
            label: pt.month,
            value: pt.events,
          }))}
          barColorClass="bg-[#0F172A] dark:bg-blue-400"
        />

        <SimpleBarChart
          title="Storage Usage by Tenant"
          subtitle={
            s.storageConfigured
              ? "From Cloudflare R2 snapshots"
              : "R2 integration unconfigured"
          }
          data={data.charts.topStorageTenants.map((pt) => ({
            label: pt.tenantName,
            value: pt.usedBytes,
            secondary: `${pt.objectCount} objects`,
          }))}
          valueFormatter={formatBytes}
          emptyMessage={
            s.storageConfigured
              ? "Run a storage scan in Storage & Usage."
              : "Cloudflare R2 is not configured."
          }
        />

        <SimpleBarChart
          title="Article Publishing Statistics"
          subtitle="Aggregate across platform tenants"
          data={[
            { label: "Published", value: data.charts.articleStats.published },
            { label: "Pending / Draft", value: data.charts.articleStats.pending },
            { label: "Archived", value: data.charts.articleStats.archived },
          ]}
        />
      </div>

      {/* Bottom Operational Feeds */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-base">Recently Created Tenants</CardTitle>
              <CardDescription>Newest newsroom workspaces</CardDescription>
            </div>
            <Link href="/super-admin/tenants">
              <Button size="sm" variant="ghost" className="text-xs text-[#2563EB]">
                All
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {data.recentTenants.length === 0 ? (
              <p className="py-4 text-xs text-muted-foreground">
                No tenants created yet.
              </p>
            ) : (
              <div className="divide-y divide-border text-sm">
                {data.recentTenants.map((t) => (
                  <Link
                    key={t.id}
                    href={`/super-admin/tenants/${t.id}`}
                    className="flex items-center justify-between py-2.5 hover:bg-muted/30"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{t.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {t.primaryDomain || "—"}
                      </p>
                    </div>
                    <Badge variant="outline">{t.status}</Badge>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-base">Recent Payments</CardTitle>
              <CardDescription>Latest billing settlements</CardDescription>
            </div>
            <Link href="/super-admin/billing">
              <Button size="sm" variant="ghost" className="text-xs text-[#2563EB]">
                All
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {data.recentPayments.length === 0 ? (
              <p className="py-4 text-xs text-muted-foreground">
                No payment transactions recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-border text-sm">
                {data.recentPayments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between py-2.5"
                  >
                    <div>
                      <p className="font-medium">{p.tenant.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {p.currency} {p.amount.toLocaleString()}
                      </p>
                    </div>
                    <Badge variant="outline">{p.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="flex items-center gap-1.5 text-base">
                <Activity className="size-4 text-[#2563EB]" />
                Recent Activities
              </CardTitle>
              <CardDescription>Immutable audit feed</CardDescription>
            </div>
            <Link href="/super-admin/audit-logs">
              <Button size="sm" variant="ghost" className="text-xs text-[#2563EB]">
                All
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {data.recentActivities.length === 0 ? (
              <p className="py-4 text-xs text-muted-foreground">
                No recent platform activity.
              </p>
            ) : (
              <div className="divide-y divide-border text-xs">
                {data.recentActivities.slice(0, 6).map((a) => (
                  <div key={a.id} className="py-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {a.action}
                      </Badge>
                      <span className="text-muted-foreground">
                        {new Date(a.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {a.actorUser?.email ?? "System"}
                      {a.tenant ? ` · ${a.tenant.name}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
