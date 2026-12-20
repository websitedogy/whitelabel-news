"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/native-auth";
import { Loader2, Search, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";

interface PlatformUserRow {
  id: string;
  email: string;
  name: string | null;
  emailVerified: boolean;
  platformRole: "NONE" | "PLATFORM_SUPER_ADMIN";
  status: "ACTIVE" | "SUSPENDED";
  lastSignInAt: string | null;
  createdAt: string;
  memberships: Array<{
    id: string;
    role: string;
    status: string;
    tenant: { id: string; name: string; slug: string };
  }>;
}

export default function SuperAdminUsersPage() {
  const { getToken } = useAuth();
  const [users, setUsers] = useState<PlatformUserRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [targetUser, setTargetUser] = useState<PlatformUserRow | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter) params.set("status", statusFilter);

      const res = await apiFetch<{
        items: PlatformUserRow[];
        pagination: { total: number; totalPages: number };
      }>(`/v1/super-admin/users?${params.toString()}`, { token });

      setUsers(res.items);
      setTotal(res.pagination.total);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load platform users.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken, page, search, statusFilter]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function handleConfirmStatus() {
    if (!targetUser) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    const nextStatus = targetUser.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    try {
      const token = await getToken();
      await apiFetch(`/v1/super-admin/users/${targetUser.id}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ status: nextStatus }),
      });
      setSuccess(`User ${targetUser.email} marked ${nextStatus}.`);
      setTargetUser(null);
      await loadUsers();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update user status.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
          Platform Users
        </h1>
        <p className="text-sm text-muted-foreground">
          Search users, inspect tenant memberships, and suspend/reactivate eligible accounts.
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
          <div className="flex flex-wrap items-center justify-between gap-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-[#2563EB]" />
              Users ({total})
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  className="h-9 w-56 pl-8"
                  placeholder="Search name or email..."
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
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-[#2563EB]" />
              Loading users...
            </div>
          ) : users.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No users match the selected filters.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-3 pr-4">User</th>
                      <th className="py-3 pr-4">Platform Role</th>
                      <th className="py-3 pr-4">Memberships</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3 pr-4">Last Sign-in</th>
                      <th className="py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 pr-4">
                          <p className="font-medium">{u.name || u.email}</p>
                          <p className="text-xs text-muted-foreground">{u.email}</p>
                        </td>
                        <td className="py-3 pr-4">
                          <Badge
                            className={
                              u.platformRole === "PLATFORM_SUPER_ADMIN"
                                ? "bg-[#2563EB] text-white"
                                : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            }
                          >
                            {u.platformRole}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          {u.memberships.length === 0 ? (
                            <span className="text-muted-foreground">None</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {u.memberships.map((m) => (
                                <Badge key={m.id} variant="outline" className="text-[10px]">
                                  {m.tenant.slug}: {m.role} ({m.status})
                                </Badge>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <Badge
                            variant={
                              u.status === "ACTIVE" ? "outline" : "destructive"
                            }
                          >
                            {u.status}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground">
                          {u.lastSignInAt
                            ? new Date(u.lastSignInAt).toLocaleString()
                            : "-"}
                        </td>
                        <td className="py-3 text-right">
                          {u.platformRole !== "PLATFORM_SUPER_ADMIN" ? (
                            <Button
                              size="sm"
                              variant={
                                u.status === "ACTIVE" ? "destructive" : "default"
                              }
                              onClick={() => setTargetUser(u)}
                            >
                              {u.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Protected
                            </span>
                          )}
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

      <ConfirmDialog
        open={Boolean(targetUser)}
        title={
          targetUser?.status === "ACTIVE"
            ? `Suspend ${targetUser.email}?`
            : `Reactivate ${targetUser?.email}?`
        }
        description="Suspending immediately blocks user logins and invalidates permission caches across all tenant memberships."
        confirmLabel={
          targetUser?.status === "ACTIVE" ? "Suspend User" : "Reactivate User"
        }
        variant={targetUser?.status === "ACTIVE" ? "danger" : "primary"}
        loading={busy}
        onCancel={() => setTargetUser(null)}
        onConfirm={() => void handleConfirmStatus()}
      />
    </div>
  );
}
