"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/native-auth";
import {
  Building2,
  ChevronRight,
  Loader2,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";
import type { SessionContextResponse, TenantChoice } from "@/lib/auth-routing";

export default function SelectTenantPage() {
  const router = useRouter();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { signOut } = useAuth();

  const [tenants, setTenants] = useState<TenantChoice[]>([]);
  const [userEmail, setUserEmail] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded) {
      return;
    }
    if (!isSignedIn) {
      router.replace("/login");
      return;
    }

    let cancelled = false;

    async function loadChoices() {
      try {
        const token = await getToken();
        if (!token) {
          router.replace("/login");
          return;
        }
        const ctx = await apiFetch<SessionContextResponse>(
          "/v1/auth/session-context",
          { token },
        );
        if (cancelled) {
          return;
        }

        if (ctx.dashboardType === "PLATFORM_SUPER_ADMIN") {
          router.replace("/super-admin/dashboard");
          return;
        }
        if (ctx.availableTenants.length === 0) {
          router.replace("/access-denied");
          return;
        }
        if (ctx.availableTenants.length === 1) {
          router.replace(ctx.redirectTo);
          return;
        }

        setUserEmail(ctx.user.email);
        setTenants(ctx.availableTenants);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load your authorized workspaces.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadChoices();
    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded, isSignedIn, router]);

  async function handleSelectTenant(tenantId: string) {
    setSelectingId(tenantId);
    setError(null);
    try {
      const token = await getToken();
      if (!token) {
        router.replace("/login");
        return;
      }
      const res = await apiFetch<{ redirectTo: string }>(
        "/v1/auth/select-tenant",
        {
          method: "POST",
          token,
          body: JSON.stringify({ tenantId }),
        },
      );
      router.replace(res.redirectTo);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to verify membership for the selected tenant.",
      );
    } finally {
      setSelectingId(null);
    }
  }

  return (
    <AuthShell>
      <Card className="border-blue-100 shadow-sm dark:border-slate-800">
        <CardHeader>
          <div className="flex items-center gap-2 text-blue-600">
            <ShieldCheck className="size-5" />
            <span className="text-xs font-semibold uppercase tracking-wide">
              Workspace Selection
            </span>
          </div>
          <CardTitle className="mt-1">Choose a Newsroom Workspace</CardTitle>
          <CardDescription>
            Signed in as <strong>{userEmail || "your account"}</strong>. Select
            which authorized tenant portal to open.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          {loading ? (
            <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin text-blue-600" />
              Loading authorized workspaces...
            </div>
          ) : (
            tenants.map((tenant) => (
              <button
                key={tenant.tenantId}
                type="button"
                disabled={selectingId !== null}
                onClick={() => void handleSelectTenant(tenant.tenantId)}
                className="flex w-full items-center justify-between rounded-lg border border-blue-100 bg-background p-3.5 text-left transition-colors hover:border-blue-400 hover:bg-blue-50/50 disabled:opacity-60 dark:border-slate-800 dark:hover:border-blue-700 dark:hover:bg-slate-900"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                    <Building2 className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {tenant.tenantName}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {tenant.primaryDomain || tenant.tenantSlug}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="outline">
                    {tenant.role === "OWNER" || tenant.role === "ADMIN"
                      ? "Tenant Admin"
                      : "Editor"}
                  </Badge>
                  {selectingId === tenant.tenantId ? (
                    <Loader2 className="size-4 animate-spin text-blue-600" />
                  ) : (
                    <ChevronRight className="size-4 text-muted-foreground" />
                  )}
                </div>
              </button>
            ))
          )}

          {error ? (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </CardContent>

        <CardFooter className="justify-between border-t border-border pt-4">
          <span className="text-xs text-muted-foreground">
            Memberships are verified on the server.
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void signOut({ redirectUrl: "/login" })}
          >
            <LogOut className="mr-1.5 size-3.5" />
            Sign out
          </Button>
        </CardFooter>
      </Card>
    </AuthShell>
  );
}
