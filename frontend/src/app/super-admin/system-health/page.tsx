"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/native-auth";
import { Activity, Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";

interface SystemHealthResponse {
  apiStatus: string;
  databaseReadiness: string;
  overallStatus: string;
  checkedAt: string;
  queue: {
    available: boolean;
    workerCount: number;
    counts: Record<string, number>;
    error: string | null;
  };
  services: Array<{
    name: string;
    category: "CORE" | "EXTERNAL";
    status: "UP" | "DOWN" | "CONFIGURED" | "UNCONFIGURED";
    lastCheckedAt: string;
    errorSummary: string | null;
  }>;
}

export default function SuperAdminSystemHealthPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<SystemHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await apiFetch<SystemHealthResponse>(
        "/v1/super-admin/system-health",
        { token },
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to inspect system health.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
            System Health & Monitoring
          </h1>
          <p className="text-sm text-muted-foreground">
            Live infrastructure readiness, BullMQ worker telemetry, and integration configuration checks (secrets redacted).
          </p>
        </div>
        <Button
          onClick={() => void loadHealth()}
          disabled={loading}
          variant="outline"
        >
          <RefreshCw className={`mr-1.5 size-4 ${loading ? "animate-spin" : ""}`} />
          Re-check Services
        </Button>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-[#2563EB]" />
          Probing services...
        </div>
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.services.map((svc) => (
              <Card
                key={svc.name}
                className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900"
              >
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-semibold">
                    {svc.name}
                  </CardTitle>
                  <Badge
                    className={
                      svc.status === "UP" || svc.status === "CONFIGURED"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : svc.status === "UNCONFIGURED"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-red-100 text-red-800"
                    }
                  >
                    {svc.status}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-1 text-xs">
                  <p className="text-muted-foreground">
                    Category: {svc.category}
                  </p>
                  <p className="text-muted-foreground">
                    Checked: {new Date(svc.lastCheckedAt).toLocaleTimeString()}
                  </p>
                  {svc.errorSummary ? (
                    <p className="text-amber-700 dark:text-amber-400">
                      {svc.errorSummary}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="size-4 text-[#2563EB]" />
                BullMQ Queue & Worker Status
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex flex-wrap gap-3">
                <Badge variant="outline">
                  API Health: {data.apiStatus}
                </Badge>
                <Badge variant="outline">
                  DB Readiness: {data.databaseReadiness.toUpperCase()}
                </Badge>
                <Badge variant="outline">
                  Connected Workers: {data.queue.workerCount}
                </Badge>
              </div>
              {data.queue.available ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {Object.entries(data.queue.counts).map(([k, v]) => (
                    <div
                      key={k}
                      className="rounded-lg border border-border p-3 text-center"
                    >
                      <p className="text-[11px] uppercase text-muted-foreground">
                        {k}
                      </p>
                      <p className="mt-1 text-lg font-bold">{v}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-destructive">{data.queue.error}</p>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
