"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/native-auth";
import { History, Loader2, UserCog, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";

interface TenantAdminMembership {
  id: string;
  role: string;
  mobileNumber: string | null;
  status: "ACTIVE" | "INVITED" | "SUSPENDED" | "REVOKED";
  tenant: { id: string; name: string; slug: string; status: string };
  user: {
    id: string;
    email: string;
    name: string | null;
    mobileNumber: string | null;
    emailVerified: boolean;
  };
}

interface PendingAdminInvite {
  id: string;
  email: string;
  fullName: string | null;
  status: string;
  expiresAt: string;
  tenant: { id: string; name: string; slug: string };
}

interface TenantOption {
  id: string;
  name: string;
  slug: string;
}

export default function SuperAdminTenantAdminsPage() {
  const { getToken } = useAuth();
  const [memberships, setMemberships] = useState<TenantAdminMembership[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingAdminInvite[]>(
    [],
  );
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [tenantId, setTenantId] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");

  const [editing, setEditing] = useState<TenantAdminMembership | null>(null);
  const [editName, setEditName] = useState("");
  const [editMobile, setEditMobile] = useState("");

  const [confirmState, setConfirmState] = useState<{
    membership: TenantAdminMembership;
    mode: "SUSPEND" | "ACTIVATE" | "REVOKE";
  } | null>(null);

  const [activityViewer, setActivityViewer] = useState<{
    email: string;
    logs: Array<{ id: string; action: string; createdAt: string }>;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const [adminsRes, tenantsRes] = await Promise.all([
        apiFetch<{
          memberships: TenantAdminMembership[];
          pendingInvitations: PendingAdminInvite[];
        }>("/v1/super-admin/tenant-admins", { token }),
        apiFetch<{ items: TenantOption[] }>(
          "/v1/super-admin/tenants?pageSize=100",
          { token },
        ),
      ]);
      setMemberships(adminsRes.memberships);
      setPendingInvites(adminsRes.pendingInvitations);
      setTenants(tenantsRes.items);
      if (!tenantId && tenantsRes.items.length > 0) {
        setTenantId(tenantsRes.items[0].id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load Tenant Admins.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken, tenantId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleInviteAdmin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch("/v1/super-admin/tenant-admins", {
        method: "POST",
        token,
        body: JSON.stringify({
          tenantId,
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          mobileNumber: mobileNumber.trim() || undefined,
        }),
      });
      setSuccess(`Tenant Admin invitation sent to ${email.trim()}.`);
      setFullName("");
      setEmail("");
      setMobileNumber("");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to invite Tenant Admin.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/super-admin/tenant-admins/${editing.id}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({
          fullName: editName.trim() || undefined,
          mobileNumber: editMobile.trim() || undefined,
        }),
      });
      setEditing(null);
      setSuccess("Tenant Admin profile updated.");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update Tenant Admin.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleViewActivity(m: TenantAdminMembership) {
    try {
      const token = await getToken();
      const res = await apiFetch<{
        logs: Array<{ id: string; action: string; createdAt: string }>;
      }>(`/v1/super-admin/tenant-admins/${m.id}/activity`, { token });
      setActivityViewer({ email: m.user.email, logs: res.logs });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load admin activity.",
      );
    }
  }

  async function handleConfirmStatus() {
    if (!confirmState) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      if (confirmState.mode === "REVOKE") {
        await apiFetch(
          `/v1/super-admin/tenant-admins/${confirmState.membership.id}`,
          { method: "DELETE", token },
        );
      } else {
        await apiFetch(
          `/v1/super-admin/tenant-admins/${confirmState.membership.id}/status`,
          {
            method: "PATCH",
            token,
            body: JSON.stringify({
              status:
                confirmState.mode === "SUSPEND" ? "SUSPENDED" : "ACTIVE",
            }),
          },
        );
      }
      setSuccess(
        `Tenant Admin ${confirmState.membership.user.email} updated (${confirmState.mode}).`,
      );
      setConfirmState(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to update Tenant Admin status.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
          Tenant Admins
        </h1>
        <p className="text-sm text-muted-foreground">
          Invite, update, suspend, reactivate, revoke, and audit tenant-scoped administrators.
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
            <UserPlus className="size-4 text-[#2563EB]" />
            Invite & Assign Tenant Admin
          </CardTitle>
          <CardDescription>
            Tenant Admins are scoped strictly to the assigned tenant and never inherit Platform Super Admin roles.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleInviteAdmin}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <div className="space-y-1.5">
              <Label htmlFor="admin-tenant">Target Tenant</Label>
              <select
                id="admin-tenant"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
                required
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.slug})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-name">Full Name</Label>
              <Input
                id="admin-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Arjun Rao"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-email">Email Address</Label>
              <Input
                id="admin-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="arjun@tenant.com"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-mobile">Mobile (optional)</Label>
              <Input
                id="admin-mobile"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="+91 9000000000"
              />
            </div>
            <div className="flex items-end">
              <Button
                type="submit"
                disabled={submitting || !tenantId}
                className="w-full bg-[#2563EB] text-white hover:bg-blue-700"
              >
                {submitting ? "Sending..." : "Invite Tenant Admin"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {editing ? (
        <Card className="border-blue-300 bg-blue-50/40 dark:border-blue-900 dark:bg-slate-900">
          <CardHeader>
            <CardTitle className="text-base">
              Edit Permitted Details: {editing.user.email}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveEdit} className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Full Name</Label>
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Mobile Number</Label>
                <Input
                  value={editMobile}
                  onChange={(e) => setEditMobile(e.target.value)}
                />
              </div>
              <div className="flex items-end gap-2">
                <Button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#2563EB] text-white hover:bg-blue-700"
                >
                  Save
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditing(null)}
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
          <CardTitle className="flex items-center gap-2 text-base">
            <UserCog className="size-4 text-[#2563EB]" />
            Assigned Tenant Admins ({memberships.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-[#2563EB]" />
              Loading Tenant Admins...
            </div>
          ) : memberships.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No Tenant Admin memberships found yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-3 pr-4">Admin User</th>
                    <th className="py-3 pr-4">Tenant</th>
                    <th className="py-3 pr-4">Role</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {memberships.map((m) => (
                    <tr key={m.id}>
                      <td className="py-3 pr-4">
                        <p className="font-medium">{m.user.name || m.user.email}</p>
                        <p className="text-xs text-muted-foreground">
                          {m.user.email}
                          {m.mobileNumber ? ` · ${m.mobileNumber}` : ""}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        {m.tenant.name} ({m.tenant.slug})
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant="outline">{m.role}</Badge>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge
                          className={
                            m.status === "ACTIVE"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                          }
                        >
                          {m.status}
                        </Badge>
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleViewActivity(m)}
                          >
                            <History className="mr-1 size-3.5" />
                            History
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditing(m);
                              setEditName(m.user.name ?? "");
                              setEditMobile(m.mobileNumber ?? m.user.mobileNumber ?? "");
                            }}
                          >
                            Edit
                          </Button>
                          {m.status === "ACTIVE" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setConfirmState({ membership: m, mode: "SUSPEND" })
                              }
                            >
                              Suspend
                            </Button>
                          ) : m.status === "SUSPENDED" ? (
                            <Button
                              size="sm"
                              onClick={() =>
                                setConfirmState({ membership: m, mode: "ACTIVATE" })
                              }
                            >
                              Reactivate
                            </Button>
                          ) : null}
                          {m.status !== "REVOKED" ? (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() =>
                                setConfirmState({ membership: m, mode: "REVOKE" })
                              }
                            >
                              Revoke
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {activityViewer ? (
        <Card className="border-blue-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              Admin Activity History: {activityViewer.email}
            </CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setActivityViewer(null)}
            >
              Close
            </Button>
          </CardHeader>
          <CardContent>
            {activityViewer.logs.length === 0 ? (
              <p className="text-xs text-muted-foreground">No recorded activity.</p>
            ) : (
              <div className="divide-y divide-border text-xs">
                {activityViewer.logs.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between py-2"
                  >
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {l.action}
                    </Badge>
                    <span className="text-muted-foreground">
                      {new Date(l.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {pendingInvites.length > 0 ? (
        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader>
            <CardTitle className="text-base">
              Pending Tenant Admin Invitations ({pendingInvites.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-border text-sm">
              {pendingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <p className="font-medium">{inv.fullName || inv.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {inv.email} · {inv.tenant.name}
                    </p>
                  </div>
                  <Badge variant="outline">PENDING VERIFICATION</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={
          confirmState
            ? `${confirmState.mode} ${confirmState.membership.user.email}?`
            : ""
        }
        description="This immediately updates membership authorization in PostgreSQL and invalidates Redis permission cache."
        confirmLabel={confirmState?.mode ?? "Confirm"}
        variant={confirmState?.mode === "ACTIVATE" ? "primary" : "danger"}
        loading={submitting}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => void handleConfirmStatus()}
      />
    </div>
  );
}
