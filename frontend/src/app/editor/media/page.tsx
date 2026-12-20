"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/native-auth";
import { Image as ImageIcon, Loader2, Lock } from "lucide-react";
import { useWorkspaceContext } from "@/components/dashboard/workspace-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";
import { hasAnyPermission } from "@/lib/auth-routing";

export default function EditorMediaPage() {
  const { getToken } = useAuth();
  const { session } = useWorkspaceContext();
  const canAccessMedia = hasAnyPermission(session.permissions, [
    "media.view",
    "media.upload",
  ]);

  const [loading, setLoading] = useState(canAccessMedia);
  const [error, setError] = useState<string | null>(null);
  const [tenantId, setTenantId] = useState<string | null>(null);

  useEffect(() => {
    if (!canAccessMedia) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function load() {
      try {
        const token = await getToken();
        const res = await apiFetch<{ tenantId: string; items: unknown[] }>(
          "/v1/editor/media",
          { token },
        );
        if (!cancelled) {
          setTenantId(res.tenantId);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load media library.",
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
  }, [canAccessMedia, getToken]);

  if (!canAccessMedia) {
    return (
      <Card className="border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="size-4 text-amber-600" />
            Permission Required: media.view
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Ask your Tenant Admin to grant <code>media.view</code> or{" "}
          <code>media.upload</code> to access the tenant media library.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Media Library</h1>
        <p className="text-sm text-muted-foreground">
          Tenant-isolated media asset foundation for workspace{" "}
          <code>{tenantId ?? session.activeTenant?.tenantId}</code>.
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
            <ImageIcon className="size-4 text-blue-600" />
            Tenant Media Assets
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-blue-600" />
              Checking media permissions...
            </div>
          ) : (
            <p className="py-6 text-sm text-muted-foreground">
              Media authorization verified cleanly. Media asset upload/storage is scoped by R2 prefix{" "}
              <code>tenants/{tenantId}/</code>.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
