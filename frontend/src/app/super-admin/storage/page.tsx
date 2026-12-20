"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/native-auth";
import {
  AlertTriangle,
  HardDrive,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { SimpleBarChart } from "@/components/dashboard/metrics-charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";

interface StorageTenantRow {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  planName: string;
  quotaMb: number;
  quotaBytes: number;
  usedBytes: number;
  remainingBytes: number;
  objectCount: number;
  usagePercent: number;
  warningLevel: "NORMAL" | "WARNING" | "CRITICAL";
  recordedAt: string | null;
  hasSnapshot: boolean;
}

interface StorageOverviewResponse {
  r2Configured: boolean;
  integrationStatus: string;
  totalUsedBytes: number;
  totalObjects: number;
  tenants: StorageTenantRow[];
  largestTenants: StorageTenantRow[];
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

export default function SuperAdminStoragePage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<StorageOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadStorage = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await apiFetch<StorageOverviewResponse>(
        "/v1/super-admin/storage",
        { token },
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load storage telemetry.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadStorage();
  }, [loadStorage]);

  async function handleScanR2() {
    setScanning(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      const res = await apiFetch<{ scannedCount: number }>(
        "/v1/super-admin/storage/scan",
        { method: "POST", token },
      );
      setSuccess(
        `Scanned R2 object prefixes for ${res.scannedCount} tenant(s).`,
      );
      await loadStorage();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to scan R2 bucket usage.",
      );
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
            Storage & Usage Monitoring
          </h1>
          <p className="text-sm text-muted-foreground">
            Per-tenant Cloudflare R2 bucket usage (`tenants/&lt;tenantId&gt;/`), quotas, and object counts.
          </p>
        </div>
        <Button
          onClick={() => void handleScanR2()}
          disabled={scanning || !data?.r2Configured}
          className="bg-[#2563EB] text-white hover:bg-blue-700"
        >
          <RefreshCw className={`mr-1.5 size-4 ${scanning ? "animate-spin" : ""}`} />
          {scanning ? "Scanning R2..." : "Scan Cloudflare R2"}
        </Button>
      </div>

      {data && !data.r2Configured ? (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          <AlertTriangle className="size-4 shrink-0" />
          <span>
            Cloudflare R2 credentials (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`) are not configured. Usage numbers are not fabricated and local upload folders are not scanned.
          </span>
        </div>
      ) : null}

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

      {loading || !data ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-[#2563EB]" />
          Loading storage metrics...
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
              <CardHeader className="pb-1">
                <CardTitle className="text-xs uppercase text-muted-foreground">
                  R2 Integration Status
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Badge
                  className={
                    data.r2Configured
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }
                >
                  {data.integrationStatus}
                </Badge>
              </CardContent>
            </Card>
            <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
              <CardHeader className="pb-1">
                <CardTitle className="text-xs uppercase text-muted-foreground">
                  Total Platform Storage
                </CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-bold">
                {formatBytes(data.totalUsedBytes)}
              </CardContent>
            </Card>
            <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
              <CardHeader className="pb-1">
                <CardTitle className="text-xs uppercase text-muted-foreground">
                  Total Stored Objects
                </CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-bold">
                {data.totalObjects.toLocaleString()}
              </CardContent>
            </Card>
          </div>

          <SimpleBarChart
            title="Largest Tenants by R2 Storage"
            subtitle="Authoritative R2 object byte totals"
            data={data.largestTenants.map((t) => ({
              label: t.tenantName,
              value: t.usedBytes,
              secondary: `${t.usagePercent}% of ${t.quotaMb} MB`,
            }))}
            valueFormatter={formatBytes}
            emptyMessage="No R2 usage snapshots recorded yet."
          />

          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <HardDrive className="size-4 text-[#2563EB]" />
                Per-Tenant Storage Quotas ({data.tenants.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.tenants.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No tenants created yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="py-3 pr-4">Tenant</th>
                        <th className="py-3 pr-4">Plan</th>
                        <th className="py-3 pr-4">Used / Quota</th>
                        <th className="py-3 pr-4">Remaining</th>
                        <th className="py-3 pr-4">Objects</th>
                        <th className="py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.tenants.map((t) => (
                        <tr key={t.tenantId}>
                          <td className="py-3 pr-4 font-medium">{t.tenantName}</td>
                          <td className="py-3 pr-4 text-xs">{t.planName}</td>
                          <td className="py-3 pr-4 text-xs">
                            {t.hasSnapshot
                              ? `${formatBytes(t.usedBytes)} / ${t.quotaMb} MB (${t.usagePercent}%)`
                              : `Not scanned / ${t.quotaMb} MB`}
                          </td>
                          <td className="py-3 pr-4 text-xs">
                            {formatBytes(t.remainingBytes)}
                          </td>
                          <td className="py-3 pr-4 text-xs">
                            {t.objectCount}
                          </td>
                          <td className="py-3">
                            <Badge
                              className={
                                t.warningLevel === "CRITICAL"
                                  ? "bg-red-100 text-red-800"
                                  : t.warningLevel === "WARNING"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-emerald-100 text-emerald-800"
                              }
                            >
                              {t.warningLevel}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
