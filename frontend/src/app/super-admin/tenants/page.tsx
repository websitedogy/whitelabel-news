"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/native-auth";
import {
  Building2,
  Edit3,
  Eye,
  Loader2,
  PlusCircle,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";

interface TenantRow {
  id: string;
  name: string;
  slug: string;
  organizationName: string | null;
  primaryDomain: string | null;
  customDomain: string | null;
  contactEmail: string | null;
  status: "PENDING_ONBOARDING" | "ACTIVE" | "SUSPENDED";
  createdAt: string;
  _count: {
    memberships: number;
    articles: number;
    invitations: number;
  };
  currentSubscription: {
    status: string;
    plan: { name: string };
  } | null;
  latestStorage: {
    usedBytes: number;
    objectCount: number;
  } | null;
}

interface PaginatedTenants {
  items: TenantRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export default function SuperAdminTenantsPage() {
  const { getToken } = useAuth();
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [subFilter, setSubFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [editingTenant, setEditingTenant] = useState<TenantRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editOrgName, setEditOrgName] = useState("");
  const [editContactEmail, setEditContactEmail] = useState("");
  const [statusTarget, setStatusTarget] = useState<TenantRow | null>(null);

  const loadTenants = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "10",
      });
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (subFilter) params.set("subscriptionStatus", subFilter);

      const res = await apiFetch<PaginatedTenants>(
        `/v1/super-admin/tenants?${params.toString()}`,
        { token },
      );
      setTenants(res.items);
      setTotalPages(res.pagination.totalPages);
      setTotalCount(res.pagination.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tenants.");
    } finally {
      setLoading(false);
    }
  }, [getToken, page, search, statusFilter, subFilter]);

  useEffect(() => {
    void loadTenants();
  }, [loadTenants]);

  function startEdit(row: TenantRow) {
    setEditingTenant(row);
    setEditName(row.name);
    setEditOrgName(row.organizationName ?? "");
    setEditContactEmail(row.contactEmail ?? "");
  }

  async function handleSaveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingTenant) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/super-admin/tenants/${editingTenant.id}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({
          name: editName.trim(),
          organizationName: editOrgName.trim(),
          contactEmail: editContactEmail.trim().toLowerCase(),
        }),
      });
      setEditingTenant(null);
      setSuccess("Tenant details updated.");
      await loadTenants();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update tenant.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmStatus() {
    if (!statusTarget) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    const nextStatus =
      statusTarget.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    try {
      const token = await getToken();
      await apiFetch(`/v1/super-admin/tenants/${statusTarget.id}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ status: nextStatus }),
      });
      setSuccess(`Tenant "${statusTarget.name}" marked ${nextStatus}.`);
      setStatusTarget(null);
      await loadTenants();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update tenant status.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
          Tenant Management
        </h1>
        <p className="text-sm text-muted-foreground">
          Provision, search, filter, inspect, suspend, or reactivate tenant portals without losing tenant data.
        </p>
      </div>

      <Link href="/super-admin/tenants/create">
        <Button className="bg-[#2563EB] text-white hover:bg-blue-700">
          <PlusCircle className="mr-1.5 size-4" />
          Create Tenant
        </Button>
      </Link>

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

      {editingTenant ? (
        <Card className="border-blue-300 bg-blue-50/40 dark:border-blue-900 dark:bg-slate-900">
          <CardHeader>
            <CardTitle className="text-base">
              Edit Tenant: {editingTenant.name}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSaveEdit}
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div className="space-y-1.5">
                <Label>Tenant Name</Label>
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Organization Name</Label>
                <Input
                  value={editOrgName}
                  onChange={(e) => setEditOrgName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Contact Email</Label>
                <Input
                  type="email"
                  value={editContactEmail}
                  onChange={(e) => setEditContactEmail(e.target.value)}
                />
              </div>
              <div className="flex gap-2 sm:col-span-2 lg:col-span-3">
                <Button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#2563EB] text-white hover:bg-blue-700"
                >
                  Save Changes
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingTenant(null)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="size-4 text-[#2563EB]" />
              All Tenants ({totalCount})
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  className="h-9 w-56 pl-8"
                  placeholder="Search name, slug, domain..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="">All Statuses</option>
                <option value="PENDING_ONBOARDING">Onboarding</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
              <select
                value={subFilter}
                onChange={(e) => {
                  setSubFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="">All Subscriptions</option>
                <option value="ACTIVE">Sub: Active</option>
                <option value="TRIAL">Sub: Trial</option>
                <option value="PAST_DUE">Sub: Past Due</option>
                <option value="SUSPENDED">Sub: Suspended</option>
                <option value="CANCELLED">Sub: Cancelled</option>
              </select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-[#2563EB]" />
              Loading tenants...
            </div>
          ) : tenants.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No matching tenants found.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-3 pr-4">Tenant / Organization</th>
                      <th className="py-3 pr-4">Domain</th>
                      <th className="py-3 pr-4">Subscription</th>
                      <th className="py-3 pr-4">Usage</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {tenants.map((tenant) => (
                      <tr key={tenant.id}>
                        <td className="py-3 pr-4">
                          <Link
                            href={`/super-admin/tenants/${tenant.id}`}
                            className="font-medium text-[#2563EB] hover:underline"
                          >
                            {tenant.name}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {tenant.organizationName || tenant.slug}
                          </p>
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          {tenant.customDomain || tenant.primaryDomain || "—"}
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          {tenant.currentSubscription ? (
                            <span>
                              <strong>{tenant.currentSubscription.plan.name}</strong>{" "}
                              ({tenant.currentSubscription.status})
                            </span>
                          ) : (
                            <span className="text-muted-foreground">No plan</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground">
                          {tenant._count.memberships} members · {tenant._count.articles} articles
                        </td>
                        <td className="py-3 pr-4">
                          <Badge
                            className={
                              tenant.status === "ACTIVE"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                : tenant.status === "SUSPENDED"
                                  ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                                  : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                            }
                          >
                            {tenant.status}
                          </Badge>
                        </td>
                        <td className="py-3 text-right">
                          <div className="flex justify-end gap-1.5">
                            <Link href={`/super-admin/tenants/${tenant.id}`}>
                              <Button type="button" size="sm" variant="outline">
                                <Eye className="mr-1 size-3.5" />
                                Details
                              </Button>
                            </Link>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => startEdit(tenant)}
                            >
                              <Edit3 className="mr-1 size-3.5" />
                              Edit
                            </Button>
                            {tenant.status !== "PENDING_ONBOARDING" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant={
                                  tenant.status === "ACTIVE"
                                    ? "destructive"
                                    : "default"
                                }
                                onClick={() => setStatusTarget(tenant)}
                              >
                                {tenant.status === "ACTIVE"
                                  ? "Suspend"
                                  : "Reactivate"}
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Page {page} of {totalPages} ({totalCount} tenants)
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

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={
          statusTarget?.status === "ACTIVE"
            ? `Suspend ${statusTarget.name}?`
            : `Reactivate ${statusTarget?.name}?`
        }
        description={
          statusTarget?.status === "ACTIVE"
            ? "Suspending this tenant preserves all tenant data while immediately blocking tenant logins and API access."
            : "Reactivating restores access for active Tenant Admins and Editors."
        }
        confirmLabel={
          statusTarget?.status === "ACTIVE" ? "Suspend Tenant" : "Activate Tenant"
        }
        variant={statusTarget?.status === "ACTIVE" ? "danger" : "primary"}
        loading={submitting}
        onCancel={() => setStatusTarget(null)}
        onConfirm={() => void handleConfirmStatus()}
      />
    </div>
  );
}
