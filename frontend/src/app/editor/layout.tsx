"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/native-auth";
import {
  FilePlus2,
  FileText,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
} from "lucide-react";
import {
  DashboardShell,
  type DashboardNavItem,
} from "@/components/dashboard/dashboard-shell";
import { WorkspaceProvider } from "@/components/dashboard/workspace-context";
import { apiFetch } from "@/lib/api-client";
import {
  hasAnyPermission,
  hasPermission,
  type SessionContextResponse,
} from "@/lib/auth-routing";

export default function EditorLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const [session, setSession] = useState<SessionContextResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSession = useCallback(async () => {
    const token = await getToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    try {
      const ctx = await apiFetch<SessionContextResponse>(
        "/v1/auth/session-context",
        { token },
      );

      if (ctx.dashboardType === "PLATFORM_SUPER_ADMIN") {
        router.replace("/super-admin/dashboard");
        return;
      }

      if (ctx.availableTenants.length === 0) {
        router.replace("/access-denied");
        return;
      }

      if (!ctx.activeTenant) {
        router.replace("/select-tenant");
        return;
      }

      if (
        ctx.activeTenant.role === "OWNER" ||
        ctx.activeTenant.role === "ADMIN"
      ) {
        router.replace("/admin/dashboard");
        return;
      }

      setSession(ctx);
    } catch {
      router.replace("/access-denied");
    } finally {
      setLoading(false);
    }
  }, [getToken, router]);

  useEffect(() => {
    if (!isLoaded) {
      return;
    }
    if (!isSignedIn) {
      router.replace("/login");
      return;
    }
    void loadSession();
  }, [isLoaded, isSignedIn, loadSession, router]);

  const dynamicNav = useMemo<DashboardNavItem[]>(() => {
    const perms = session?.permissions ?? [];
    const items: DashboardNavItem[] = [
      {
        label: "Dashboard",
        href: "/editor/dashboard",
        icon: <LayoutDashboard className="size-4" />,
      },
    ];

    if (
      hasAnyPermission(perms, [
        "articles.view",
        "articles.review",
        "articles.approve",
        "articles.publish",
      ])
    ) {
      items.push({
        label: "Articles",
        href: "/editor/articles",
        icon: <FileText className="size-4" />,
      });
    }

    if (hasPermission(perms, "articles.create")) {
      items.push({
        label: "Create Article",
        href: "/editor/articles/create",
        icon: <FilePlus2 className="size-4" />,
      });
    }

    if (hasAnyPermission(perms, ["media.view", "media.upload"])) {
      items.push({
        label: "Media Library",
        href: "/editor/media",
        icon: <ImageIcon className="size-4" />,
      });
    }

    return items;
  }, [session?.permissions]);

  if (loading || !session || !session.activeTenant) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-5 animate-spin text-blue-600" />
          <span>Loading your permission-scoped editor workspace...</span>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceProvider value={{ session, refreshSession: loadSession }}>
      <DashboardShell
        roleLabel="Tenant Editor"
        tenantName={session.activeTenant.tenantName}
        tenantDomain={
          session.activeTenant.primaryDomain || session.activeTenant.tenantSlug
        }
        userName={session.user.name}
        userEmail={session.user.email}
        canSwitchTenant={session.availableTenants.length > 1}
        navItems={dynamicNav}
      >
        {children}
      </DashboardShell>
    </WorkspaceProvider>
  );
}
