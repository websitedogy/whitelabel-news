"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/native-auth";
import { KeyRound, Loader2 } from "lucide-react";
import {
  PermissionMatrix,
  type CatalogPermission,
} from "@/components/permissions/permission-matrix";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";

export default function TenantAdminPermissionsPage() {
  const { getToken } = useAuth();
  const [catalog, setCatalog] = useState<CatalogPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadCatalog() {
      try {
        const token = await getToken();
        const res = await apiFetch<{ permissions: CatalogPermission[] }>(
          "/v1/admin/permissions/catalog",
          { token },
        );
        if (!cancelled) {
          setCatalog(res.permissions);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load permission catalog.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void loadCatalog();
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <KeyRound className="size-6 text-blue-600" />
            Tenant Permission Catalog
          </h1>
          <p className="text-sm text-muted-foreground">
            All {catalog.length} tenant-scoped permissions available for assignment to editors. Platform permissions cannot be granted here.
          </p>
        </div>
        <Link href="/admin/editors">
          <Button className="bg-blue-600 text-white hover:bg-blue-700">
            Assign Permissions per Editor
          </Button>
        </Link>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-blue-600" />
          Loading permission catalog...
        </div>
      ) : (
        <PermissionMatrix
          catalog={catalog}
          selected={catalog.map((c) => c.key)}
          readOnly
        />
      )}
    </div>
  );
}
