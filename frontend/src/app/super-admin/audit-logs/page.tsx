"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/native-auth";
import { FileClock, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";

interface AuditLogRow {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  ipAddress: string | null;
  createdAt: string;
  actorUser?: { email: string; name: string | null } | null;
  tenant?: { name: string; slug: string } | null;
}

export default function SuperAdminAuditLogsPage() {
  const { getToken } = useAuth();
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [actionFilter, setActionFilter] = useState("");
  const [targetTypeFilter, setTargetTypeFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "25",
      });
      if (actionFilter.trim()) params.set("action", actionFilter.trim());
      if (targetTypeFilter.trim()) {
        params.set("targetType", targetTypeFilter.trim());
      }
      if (fromDate) params.set("from", new Date(fromDate).toISOString());
      if (toDate) params.set("to", new Date(toDate).toISOString());

      const res = await apiFetch<{
        items: AuditLogRow[];
        pagination: { total: number; totalPages: number };
      }>(`/v1/super-admin/audit-logs?${params.toString()}`, { token });
      setLogs(res.items);
      setTotal(res.pagination.total);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load audit logs.",
      );
    } finally {
      setLoading(false);
    }
  }, [actionFilter, fromDate, getToken, page, targetTypeFilter, toDate]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
          Immutable Audit Logs
        </h1>
        <p className="text-sm text-muted-foreground">
          Read-only security, billing, domain, tenant, and user audit events.
        </p>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <FileClock className="size-4 text-[#2563EB]" />
              Audit Events ({total})
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <Input
                className="h-9 w-44"
                placeholder="Filter action..."
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
              />
              <Input
                className="h-9 w-40"
                placeholder="Resource type..."
                value={targetTypeFilter}
                onChange={(e) => {
                  setTargetTypeFilter(e.target.value);
                  setPage(1);
                }}
              />
              <Input
                type="date"
                className="h-9 w-36"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
              />
              <Input
                type="date"
                className="h-9 w-36"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-[#2563EB]" />
              Loading audit trail...
            </div>
          ) : logs.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No matching audit log entries found.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-3 pr-4">Action</th>
                      <th className="py-3 pr-4">Tenant</th>
                      <th className="py-3 pr-4">Actor</th>
                      <th className="py-3 pr-4">Target</th>
                      <th className="py-3 pr-4">IP Address</th>
                      <th className="py-3">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {logs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-3 pr-4">
                          <Badge variant="outline" className="font-mono text-xs">
                            {log.action}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          {log.tenant ? log.tenant.name : "Platform"}
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          {log.actorUser?.email ?? "System"}
                        </td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground">
                          {log.targetType}
                        </td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground">
                          {log.ipAddress || "-"}
                        </td>
                        <td className="py-3 text-xs text-muted-foreground">
                          {new Date(log.createdAt).toLocaleString()}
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
    </div>
  );
}
