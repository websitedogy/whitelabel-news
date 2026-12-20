"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/native-auth";
import {
  FilePlus2,
  FileText,
  Loader2,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { useWorkspaceContext } from "@/components/dashboard/workspace-context";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";

interface AdminOverviewResponse {
  stats: {
    activeEditors: number;
    suspendedEditors: number;
    pendingInvites: number;
    templatesCount: number;
    articlesCount: number;
  };
}

export default function TenantAdminDashboardPage() {
  const { getToken } = useAuth();
  const { session } = useWorkspaceContext();
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const token = await getToken();
      const res = await apiFetch<AdminOverviewResponse>("/v1/admin/overview", {
        token,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load overview.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-blue-600" />
        Loading tenant dashboard...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
        {error || "Unable to load Tenant Admin overview."}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {session.activeTenant?.tenantName} — Admin Dashboard
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage tenant editors, granular permissions, role templates, and newsroom governance.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/articles/create">
            <Button className="bg-blue-600 text-white hover:bg-blue-700">
              <FilePlus2 className="mr-1.5 size-4" />
              Post Article
            </Button>
          </Link>
          <Link href="/admin/permissions">
            <Button variant="outline">Permission Matrix</Button>
          </Link>
          <Link href="/admin/editors/create">
            <Button className="bg-blue-600 text-white hover:bg-blue-700">
              <UserPlus className="mr-1.5 size-4" />
              Invite Editor
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Active Editors
            </CardTitle>
            <UserCheck className="size-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.stats.activeEditors}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {data.stats.suspendedEditors} suspended
            </p>
          </CardContent>
        </Card>

        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Pending Invites
            </CardTitle>
            <Users className="size-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.stats.pendingInvites}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Awaiting email verification
            </p>
          </CardContent>
        </Card>

        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Role Templates
            </CardTitle>
            <ShieldCheck className="size-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.stats.templatesCount}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Tenant-scoped templates
            </p>
          </CardContent>
        </Card>

        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tenant Articles
            </CardTitle>
            <FileText className="size-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.stats.articlesCount}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Isolated by tenant RLS
            </p>
          </CardContent>
        </Card>
      </div>

    </div>
  );
}
