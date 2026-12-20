"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/native-auth";
import {
  CheckCircle2,
  Globe,
  Loader2,
  PlusCircle,
  ShieldCheck,
} from "lucide-react";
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

interface DomainRow {
  id: string;
  tenantId: string;
  domain: string;
  status: "PENDING" | "ACTIVE" | "SUSPENDED" | "REMOVED";
  isPrimary: boolean;
  verificationStatus: string;
  routingStatus: string;
  routingMethod: string;
  dnsTxtHost: string | null;
  dnsTxtToken: string | null;
  verifiedAt: string | null;
  lastCheckedAt: string | null;
  sslStatus: string;
  routingInstructions: {
    configured: boolean;
    records: Array<{ type: string; name: string; value: string }>;
    message: string;
  };
  createdAt: string;
  tenant: { id: string; name: string; slug: string };
}

interface TenantOption {
  id: string;
  name: string;
}

export default function SuperAdminDomainsPage() {
  const { getToken } = useAuth();
  const [domains, setDomains] = useState<DomainRow[]>([]);
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [tenantId, setTenantId] = useState("");
  const [newDomain, setNewDomain] = useState("");
  const [routingMethod, setRoutingMethod] = useState<"CNAME" | "APEX">("APEX");
  const [isPrimary, setIsPrimary] = useState(false);

  const [statusTarget, setStatusTarget] = useState<{
    row: DomainRow;
    nextStatus: "ACTIVE" | "SUSPENDED" | "REMOVED";
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const [domRes, tenantRes] = await Promise.all([
        apiFetch<{ items: DomainRow[] }>(
          "/v1/super-admin/domains?pageSize=50",
          {
            token,
          },
        ),
        apiFetch<{ items: TenantOption[] }>(
          "/v1/super-admin/tenants?pageSize=100",
          { token },
        ),
      ]);
      setDomains(domRes.items);
      setTenants(tenantRes.items);
      if (!tenantId && tenantRes.items.length > 0) {
        setTenantId(tenantRes.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load domains.");
    } finally {
      setLoading(false);
    }
  }, [getToken, tenantId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleAddDomain(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      const res = await apiFetch<{
        challenges: Array<{
          domain: string;
          txtHost: string;
          txtValue: string;
          routingInstructions: {
            records: Array<{ type: string; name: string; value: string }>;
            message: string;
          };
        }>;
      }>("/v1/super-admin/domains", {
        method: "POST",
        token,
        body: JSON.stringify({
          tenantId,
          domain: newDomain.trim().toLowerCase(),
          isPrimary,
          routingMethod,
        }),
      });
      setSuccess(res.challenges.map((challenge) => [
        `${challenge.domain}: TXT ${challenge.txtHost} = ${challenge.txtValue}`,
        ...challenge.routingInstructions.records.map(
          (record) =>
            `${challenge.domain}: ${record.type} ${record.name} -> ${record.value}`,
        ),
        challenge.routingInstructions.message,
      ].join("\n")).join("\n"));
      setNewDomain("");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to register domain.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerify(domainId: string) {
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/super-admin/domains/${domainId}/verify`, {
        method: "POST",
        token,
      });
      setSuccess("DNS TXT ownership verified and dynamic CORS cache updated.");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "DNS TXT verification failed.",
      );
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReadiness(domainId: string) {
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      const result = await apiFetch<{
        readiness: { routingMessage: string; sslMessage: string };
      }>(`/v1/super-admin/domains/${domainId}/readiness`, {
        method: "POST",
        token,
      });
      setSuccess(
        `${result.readiness.routingMessage} ${result.readiness.sslMessage}`,
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Domain readiness check failed.",
      );
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRenewChallenge(domainId: string) {
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      const result = await apiFetch<{
        challenge: { txtHost: string; txtValue: string };
      }>(`/v1/super-admin/domains/${domainId}/challenge`, {
        method: "POST",
        token,
      });
      setSuccess(
        `New TXT challenge issued. Add ${result.challenge.txtHost} = ${result.challenge.txtValue}.`,
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not renew TXT challenge.",
      );
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetPrimary(domainId: string) {
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/super-admin/domains/${domainId}/primary`, {
        method: "PATCH",
        token,
      });
      setSuccess("Primary domain updated.");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to set primary domain.",
      );
    }
  }

  async function handleConfirmStatus() {
    if (!statusTarget) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/super-admin/domains/${statusTarget.row.id}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ status: statusTarget.nextStatus }),
      });
      setSuccess(
        `Domain ${statusTarget.row.domain} marked ${statusTarget.nextStatus}.`,
      );
      setStatusTarget(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update domain status.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
          Domain Management
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage tenant custom domains, server-side DNS TXT ownership
          verification, routing, SSL readiness, and CORS allowlisting.
        </p>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}
      {success ? (
        <div         className="whitespace-pre-line rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {success}
        </div>
      ) : null}

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <PlusCircle className="size-4 text-[#2563EB]" />
            Register Custom Domain Challenge
          </CardTitle>
          <CardDescription>
            Each root domain is paired with its www alias. Each domain remains
            pending until ownership, configured routing, and SSL are verified.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleAddDomain}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="space-y-1.5">
              <Label>Tenant</Label>
              <select
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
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
              <Label>Root Custom Domain</Label>
              <Input
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                placeholder="publisher.com"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Root DNS routing</Label>
              <select
                value={routingMethod}
                onChange={(e) =>
                  setRoutingMethod(e.target.value as "CNAME" | "APEX")
                }
                className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="APEX">Configured A/AAAA records</option>
                <option value="CNAME">
                  Configured CNAME (if provider supports apex)
                </option>
              </select>
            </div>
            <label className="flex items-end pb-2 text-sm gap-2">
              <input
                type="checkbox"
                checked={isPrimary}
                onChange={(e) => setIsPrimary(e.target.checked)}
                className="size-4 accent-[#2563EB]"
              />
              Set as Primary after verification
            </label>
            <div className="flex items-end">
              <Button
                type="submit"
                disabled={submitting || !tenantId}
                className="w-full bg-[#2563EB] text-white hover:bg-blue-700"
              >
                {submitting ? "Issuing..." : "Issue TXT Challenge"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Globe className="size-4 text-[#2563EB]" />
            Tenant Custom Domains ({domains.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-[#2563EB]" />
              Loading domains...
            </div>
          ) : domains.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No domains registered yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-3 pr-4">Domain</th>
                    <th className="py-3 pr-4">Tenant</th>
                    <th className="py-3 pr-4">DNS / Verification</th>
                    <th className="py-3 pr-4">SSL Status</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {domains.map((d) => (
                    <tr key={d.id}>
                      <td className="py-3 pr-4">
                        <p className="font-mono font-medium">{d.domain}</p>
                        <div className="flex gap-1 mt-0.5">
                          <Badge variant="outline" className="text-[10px]">
                            CUSTOM DOMAIN
                          </Badge>
                          {d.isPrimary ? (
                            <Badge className="bg-[#2563EB] text-white text-[10px]">
                              PRIMARY
                            </Badge>
                          ) : null}
                        </div>
                        {d.dnsTxtHost &&
                        d.dnsTxtToken &&
                        d.verificationStatus !== "VERIFIED" ? (
                          <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                            TXT: {d.dnsTxtHost} = {d.dnsTxtToken}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4 text-xs">{d.tenant.name}</td>
                      <td className="py-3 pr-4 text-xs">
                        <Badge
                          className={
                            d.verificationStatus === "VERIFIED"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-amber-100 text-amber-800"
                          }
                        >
                          {d.verificationStatus}
                        </Badge>
                        {d.lastCheckedAt ? (
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            Checked:{" "}
                            {new Date(d.lastCheckedAt).toLocaleDateString()}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <p>Routing: {d.routingStatus}</p>
                        <p>SSL: {d.sslStatus}</p>
                        {d.routingInstructions.records.map((record, index) => (
                          <p
                            key={`${record.type}-${record.name}-${index}`}
                            className="mt-1 break-all font-mono text-[10px] text-muted-foreground"
                          >
                            {record.type} {record.name} → {record.value}
                          </p>
                        ))}
                        <p className="mt-1 max-w-xs text-[10px] text-muted-foreground">
                          {d.routingInstructions.message}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant="outline">{d.status}</Badge>
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {d.verificationStatus !== "VERIFIED" &&
                          d.status !== "ACTIVE" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={submitting}
                              onClick={() => void handleVerify(d.id)}
                            >
                              <ShieldCheck className="mr-1 size-3.5" />
                              Verify TXT
                            </Button>
                          ) : null}
                          {d.verificationStatus !== "VERIFIED" &&
                          d.status !== "ACTIVE" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={submitting}
                              onClick={() => void handleRenewChallenge(d.id)}
                            >
                              Renew TXT
                            </Button>
                          ) : null}
                          {d.verificationStatus === "VERIFIED" &&
                          d.status !== "ACTIVE" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={submitting}
                              onClick={() => void handleReadiness(d.id)}
                            >
                              Check Routing + SSL
                            </Button>
                          ) : null}
                          {!d.isPrimary &&
                          d.status === "ACTIVE" &&
                          d.verificationStatus === "VERIFIED" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void handleSetPrimary(d.id)}
                            >
                              <CheckCircle2 className="mr-1 size-3.5" />
                              Set Primary
                            </Button>
                          ) : null}
                          {d.status === "ACTIVE" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setStatusTarget({
                                  row: d,
                                  nextStatus: "SUSPENDED",
                                })
                              }
                            >
                              Suspend
                            </Button>
                          ) : d.status === "SUSPENDED" ||
                            d.status === "PENDING" ? (
                            <Button
                              size="sm"
                              disabled={submitting}
                              onClick={() =>
                                setStatusTarget({
                                  row: d,
                                  nextStatus: "ACTIVE",
                                })
                              }
                            >
                              Activate
                            </Button>
                          ) : null}
                          {d.status !== "REMOVED" ? (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() =>
                                setStatusTarget({
                                  row: d,
                                  nextStatus: "REMOVED",
                                })
                              }
                            >
                              Remove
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

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={
          statusTarget
            ? `${statusTarget.nextStatus} domain ${statusTarget.row.domain}?`
            : ""
        }
        description="Suspending or removing a custom domain immediately invalidates CORS allowlisting and tenant host resolution."
        confirmLabel={statusTarget?.nextStatus ?? "Confirm"}
        variant={statusTarget?.nextStatus === "ACTIVE" ? "primary" : "danger"}
        loading={submitting}
        onCancel={() => setStatusTarget(null)}
        onConfirm={() => void handleConfirmStatus()}
      />
    </div>
  );
}
