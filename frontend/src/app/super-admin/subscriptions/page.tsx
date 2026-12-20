"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/native-auth";
import { History, Loader2, PlusCircle, Receipt } from "lucide-react";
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

interface SubscriptionRow {
  id: string;
  tenantId: string;
  planId: string;
  status: string;
  billingCycle: string;
  effectiveMaxEditors: number;
  effectiveMaxStorageMb: number;
  effectiveMaxArticles: number | null;
  currentPeriodEnd: string;
  trialEndsAt: string | null;
  tenant: { id: string; name: string; slug: string };
  plan: { id: string; name: string; monthlyPrice: number };
}

interface TenantOption {
  id: string;
  name: string;
  slug: string;
}

interface PlanOption {
  id: string;
  name: string;
  status: string;
}

export default function SuperAdminSubscriptionsPage() {
  const { getToken } = useAuth();
  const [subs, setSubs] = useState<SubscriptionRow[]>([]);
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [assignTenantId, setAssignTenantId] = useState("");
  const [assignPlanId, setAssignPlanId] = useState("");
  const [billingCycle, setBillingCycle] = useState<"MONTHLY" | "ANNUAL">(
    "MONTHLY",
  );
  const [initialStatus, setInitialStatus] = useState<"ACTIVE" | "TRIAL">(
    "TRIAL",
  );
  const [trialDays, setTrialDays] = useState("14");
  const [reason, setReason] = useState("");

  const [historyModal, setHistoryModal] = useState<{
    tenantName: string;
    rows: Array<{
      id: string;
      nextStatus: string;
      previousStatus: string | null;
      reason: string | null;
      createdAt: string;
      plan: { name: string };
      previousPlan: { name: string } | null;
    }>;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "20",
      });
      if (statusFilter) params.set("status", statusFilter);

      const [subsRes, tenantsRes, plansRes] = await Promise.all([
        apiFetch<{
          items: SubscriptionRow[];
          pagination: { totalPages: number };
        }>(`/v1/super-admin/subscriptions?${params.toString()}`, { token }),
        apiFetch<{ items: TenantOption[] }>(
          "/v1/super-admin/tenants?pageSize=100",
          { token },
        ),
        apiFetch<PlanOption[]>("/v1/super-admin/plans", { token }),
      ]);

      setSubs(subsRes.items);
      setTotalPages(subsRes.pagination.totalPages);
      setTenants(tenantsRes.items);
      const activePlans = plansRes.filter((p) => p.status === "ACTIVE");
      setPlans(activePlans);
      if (!assignTenantId && tenantsRes.items.length > 0) {
        setAssignTenantId(tenantsRes.items[0].id);
      }
      if (!assignPlanId && activePlans.length > 0) {
        setAssignPlanId(activePlans[0].id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load subscriptions.",
      );
    } finally {
      setLoading(false);
    }
  }, [assignPlanId, assignTenantId, getToken, page, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleAssign(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch("/v1/super-admin/subscriptions", {
        method: "POST",
        token,
        body: JSON.stringify({
          tenantId: assignTenantId,
          planId: assignPlanId,
          billingCycle,
          status: initialStatus,
          trialDays: initialStatus === "TRIAL" ? Number(trialDays) : undefined,
          reason: reason.trim() || undefined,
        }),
      });
      setSuccess("Tenant subscription assigned and recorded in audit log.");
      setReason("");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to assign subscription.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(
    sub: SubscriptionRow,
    nextStatus: string,
  ) {
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/super-admin/subscriptions/${sub.id}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({
          status: nextStatus,
          reason: `Status set to ${nextStatus} by Super Admin`,
        }),
      });
      setSuccess(
        `Subscription for ${sub.tenant.name} updated to ${nextStatus}.`,
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update subscription.",
      );
    }
  }

  async function handleViewHistory(sub: SubscriptionRow) {
    try {
      const token = await getToken();
      const res = await apiFetch<{
        history: Array<{
          id: string;
          nextStatus: string;
          previousStatus: string | null;
          reason: string | null;
          createdAt: string;
          plan: { name: string };
          previousPlan: { name: string } | null;
        }>;
      }>(`/v1/super-admin/subscriptions/${sub.id}/history`, { token });
      setHistoryModal({ tenantName: sub.tenant.name, rows: res.history });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load history.",
      );
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
          Tenant Subscriptions
        </h1>
        <p className="text-sm text-muted-foreground">
          Assign plans, configure trials, manage renewals, and preserve subscription limit snapshots.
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
            Assign Subscription Plan to Tenant
          </CardTitle>
          <CardDescription>
            Records plan history and snapshots limits automatically on assignment.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleAssign}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6"
          >
            <div className="space-y-1.5">
              <Label>Tenant</Label>
              <select
                value={assignTenantId}
                onChange={(e) => setAssignTenantId(e.target.value)}
                required
                className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Plan</Label>
              <select
                value={assignPlanId}
                onChange={(e) => setAssignPlanId(e.target.value)}
                required
                className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Billing Cycle</Label>
              <select
                value={billingCycle}
                onChange={(e) =>
                  setBillingCycle(e.target.value as "MONTHLY" | "ANNUAL")
                }
                className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="MONTHLY">Monthly</option>
                <option value="ANNUAL">Annual</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Initial Status</Label>
              <select
                value={initialStatus}
                onChange={(e) =>
                  setInitialStatus(e.target.value as "ACTIVE" | "TRIAL")
                }
                className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="TRIAL">Trial</option>
                <option value="ACTIVE">Active</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Trial Days</Label>
              <Input
                type="number"
                min={1}
                max={90}
                value={trialDays}
                onChange={(e) => setTrialDays(e.target.value)}
                disabled={initialStatus !== "TRIAL"}
              />
            </div>
            <div className="flex items-end">
              <Button
                type="submit"
                disabled={submitting || !assignTenantId || !assignPlanId}
                className="w-full bg-[#2563EB] text-white hover:bg-blue-700"
              >
                {submitting ? "Assigning..." : "Assign Plan"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Receipt className="size-4 text-[#2563EB]" />
            Subscriptions
          </CardTitle>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="TRIAL">Trial</option>
            <option value="PAST_DUE">Past Due</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="EXPIRED">Expired</option>
          </select>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-[#2563EB]" />
              Loading subscriptions...
            </div>
          ) : subs.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No subscriptions found.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-3 pr-4">Tenant</th>
                      <th className="py-3 pr-4">Plan & Cycle</th>
                      <th className="py-3 pr-4">Effective Limits</th>
                      <th className="py-3 pr-4">Period / Trial End</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {subs.map((sub) => (
                      <tr key={sub.id}>
                        <td className="py-3 pr-4 font-medium">{sub.tenant.name}</td>
                        <td className="py-3 pr-4 text-xs">
                          <strong>{sub.plan.name}</strong> ({sub.billingCycle})
                        </td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground">
                          {sub.effectiveMaxEditors} editors ·{" "}
                          {sub.effectiveMaxStorageMb} MB
                        </td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground">
                          {new Date(
                            sub.trialEndsAt || sub.currentPeriodEnd,
                          ).toLocaleDateString()}
                        </td>
                        <td className="py-3 pr-4">
                          <Badge variant="outline">{sub.status}</Badge>
                        </td>
                        <td className="py-3 text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <select
                              aria-label="Update subscription status"
                              value={sub.status}
                              onChange={(e) =>
                                void handleStatusChange(sub, e.target.value)
                              }
                              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                            >
                              <option value="ACTIVE">ACTIVE</option>
                              <option value="TRIAL">TRIAL</option>
                              <option value="PAST_DUE">PAST_DUE</option>
                              <option value="SUSPENDED">SUSPENDED</option>
                              <option value="CANCELLED">CANCELLED</option>
                              <option value="EXPIRED">EXPIRED</option>
                            </select>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void handleViewHistory(sub)}
                            >
                              <History className="mr-1 size-3" />
                              History
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Page {page} of {totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {historyModal ? (
        <Card className="border-blue-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              Subscription History: {historyModal.tenantName}
            </CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setHistoryModal(null)}
            >
              Close
            </Button>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-border text-xs">
              {historyModal.rows.map((h) => (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div>
                    <Badge variant="outline">{h.nextStatus}</Badge>{" "}
                    <span className="ml-1 font-medium">{h.plan.name}</span>
                    {h.reason ? (
                      <span className="ml-2 text-muted-foreground">
                        ({h.reason})
                      </span>
                    ) : null}
                  </div>
                  <span className="text-muted-foreground">
                    {new Date(h.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
