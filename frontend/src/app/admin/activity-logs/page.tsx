"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/native-auth";
import { FileClock, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";

interface ActivityRow {
  id: string;
  action: string;
  targetType: string;
  createdAt: string;
  actorUser?: { email: string; name: string | null } | null;
}

export default function TenantAdminActivityLogsPage() {
  const { getToken } = useAuth();
  const [logs, setLogs] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const token = await getToken();
        const res = await apiFetch<ActivityRow[]>("/v1/admin/activity-logs", {
          token,
        });
        if (!cancelled) {
          setLogs(res);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load activity logs.",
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Activity Logs</h1>
        <p className="text-sm text-muted-foreground">
          Editor invitations, permission updates, and editorial audit trail for your tenant.
        </p>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileClock className="size-4 text-blue-600" />
            Tenant Audit Trail ({logs.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-blue-600" />
              Loading activity logs...
            </div>
          ) : logs.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No tenant audit events recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-border text-sm">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div>
                    <Badge variant="outline" className="font-mono text-xs">
                      {log.action}
                    </Badge>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Actor: {log.actorUser?.email ?? "System"} · Target:{" "}
                      {log.targetType}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(log.createdAt).toLocaleString()}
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
