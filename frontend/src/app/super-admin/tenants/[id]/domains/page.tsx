"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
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

interface TenantDomainRow {
  id: string;
  domain: string;
  status: string;
  isPrimary: boolean;
  verificationStatus: string;
  routingMethod: string;
  routingStatus: string;
  sslStatus: string;
  dnsTxtHost: string | null;
  dnsTxtToken: string | null;
  challengeExpiresAt: string | null;
  verifiedAt: string | null;
  routingInstructions: {
    configured: boolean;
    records: Array<{ type: string; name: string; value: string }>;
    message: string;
  };
}

interface OnboardingResponse {
  tenant: { id: string; name: string; status: string };
  domains: TenantDomainRow[];
}

export default function TenantDomainsPage() {
  const params = useParams<{ id: string }>();
  const tenantId = params.id;
  const { getToken } = useAuth();
  const [data, setData] = useState<OnboardingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [domain, setDomain] = useState("");
  const [routingMethod, setRoutingMethod] = useState<"CNAME" | "APEX">("CNAME");
  const [makePrimary, setMakePrimary] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const result = await apiFetch<OnboardingResponse>(
        `/v1/super-admin/tenants/${tenantId}/onboarding`,
        { token },
      );
      setData(result);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Failed to load domain onboarding.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken, tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function addDomain(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      await apiFetch("/v1/super-admin/domains", {
        method: "POST",
        token,
        body: JSON.stringify({
          tenantId,
          domain: domain.trim().toLowerCase(),
          routingMethod,
          isPrimary: makePrimary,
        }),
      });
      setDomain("");
      setNotice(
        "Domain challenge created. Configure the displayed DNS records, then verify them.",
      );
      await load();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Failed to add custom domain.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function runDomainAction(
    domainId: string,
    action: "verify" | "readiness" | "primary" | "challenge",
  ) {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/super-admin/domains/${domainId}/${action}`, {
        method: action === "primary" ? "PATCH" : "POST",
        token,
      });
      setNotice(
        action === "verify"
          ? "Backend DNS ownership verification completed."
          : action === "readiness"
            ? "Backend routing and TLS readiness check completed; see the returned domain statuses."
            : action === "challenge"
              ? "A new TXT challenge was issued. Add the updated record shown below."
              : "Primary domain updated.",
      );
      await load();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : `Domain ${action} failed.`,
      );
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading domains...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href={`/super-admin/tenants/${tenantId}`}>
            <Button variant="outline" size="sm">
              <ArrowLeft className="mr-1.5 size-4" />
              Tenant
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-semibold">Domain setup</h1>
            <p className="text-sm text-muted-foreground">
              {data?.tenant.name} · tenant status {data?.tenant.status}
            </p>
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw className="mr-1.5 size-4" />
          Refresh
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          className="rounded-md border bg-muted/40 p-3 text-sm"
        >
          {notice}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Add custom domain</CardTitle>
          <CardDescription>
            Add a root domain; its www alias is registered with it. Ownership
            verification, traffic routing, and SSL are separate checks.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={addDomain}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="custom-domain">Root custom domain</Label>
              <Input
                id="custom-domain"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="publisher.com"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="routing-method">Root DNS routing</Label>
              <select
                id="routing-method"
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
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                checked={makePrimary}
                onChange={(e) => setMakePrimary(e.target.checked)}
                className="size-4 accent-[#2563EB]"
              />
              Make primary after verified
            </label>
            <div className="flex items-end">
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? "Adding..." : "Add domain"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {data?.domains.map((entry) => (
          <Card key={entry.id}>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                    <span className="font-mono">{entry.domain}</span>
                    <Badge variant="outline">CUSTOM DOMAIN</Badge>
                    {entry.isPrimary ? <Badge>PRIMARY</Badge> : null}
                  </CardTitle>
                  <CardDescription className="mt-1">
                    Status: {entry.status} · ownership:{" "}
                    {entry.verificationStatus} · routing: {entry.routingStatus}{" "}
                    · SSL: {entry.sslStatus}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  {entry.verificationStatus !== "VERIFIED" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => void runDomainAction(entry.id, "verify")}
                    >
                      <ShieldCheck className="mr-1.5 size-4" />
                      Verify TXT
                    </Button>
                  ) : null}
                  {entry.status !== "ACTIVE" &&
                  entry.verificationStatus !== "VERIFIED" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={submitting}
                      onClick={() =>
                        void runDomainAction(entry.id, "challenge")
                      }
                    >
                      Renew TXT challenge
                    </Button>
                  ) : null}
                  {entry.verificationStatus === "VERIFIED" &&
                  entry.status !== "ACTIVE" ? (
                    <Button
                      size="sm"
                      disabled={submitting}
                      onClick={() =>
                        void runDomainAction(entry.id, "readiness")
                      }
                    >
                      Check routing + SSL
                    </Button>
                  ) : null}
                  {entry.status === "ACTIVE" && !entry.isPrimary ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => void runDomainAction(entry.id, "primary")}
                    >
                      Set primary
                    </Button>
                  ) : null}
                </div>
              </div>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {entry.dnsTxtHost &&
              entry.dnsTxtToken &&
              entry.verificationStatus !== "VERIFIED" ? (
                <div className="rounded-md border p-3 text-sm">
                  <p className="font-medium">Ownership TXT record</p>
                  <p className="mt-1 break-all font-mono text-xs">
                    Name: {entry.dnsTxtHost}
                  </p>
                  <p className="break-all font-mono text-xs">
                    Value: {entry.dnsTxtToken}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {entry.challengeExpiresAt
                      ? `Expires ${new Date(entry.challengeExpiresAt).toLocaleString()}`
                      : "No expiry available"}
                  </p>
                </div>
              ) : null}
              <div className="rounded-md border p-3 text-sm">
                <p className="font-medium">Traffic routing DNS</p>
                {entry.routingInstructions.records.length > 0 ? (
                  <div className="mt-1 space-y-1">
                    {entry.routingInstructions.records.map((record, index) => (
                      <p
                        key={`${record.type}-${record.name}-${index}`}
                        className="break-all font-mono text-xs"
                      >
                        {record.type} · {record.name} → {record.value}
                      </p>
                    ))}
                  </div>
                ) : null}
                <p className="mt-2 text-xs text-muted-foreground">
                  {entry.routingInstructions.message}
                </p>
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                TXT ownership alone does not route traffic or activate SSL. The
                backend checks the configured DNS target and the live TLS
                certificate before marking the domain active.
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
