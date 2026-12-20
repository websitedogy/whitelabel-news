"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/native-auth";
import {
  FileClock,
  FilePlus2,
  FileText,
  FolderTree,
  Globe,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LayoutTemplate,
  MousePointer2,
  Megaphone,
  Puzzle,
  Menu as MenuIcon,
  FileStack,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  WalletCards,
} from "lucide-react";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { WorkspaceProvider } from "@/components/dashboard/workspace-context";
import { apiFetch } from "@/lib/api-client";
import type { SessionContextResponse } from "@/lib/auth-routing";

const TENANT_ADMIN_NAV = [
  {
    label: "Dashboard",
    href: "/admin/dashboard",
    icon: <LayoutDashboard className="size-4" />,
  },
  {
    label: "Editors",
    href: "/admin/editors",
    icon: <Users className="size-4" />,
  },
  {
    label: "Create Editor",
    href: "/admin/editors/create",
    icon: <UserPlus className="size-4" />,
  },
  {
    label: "Roles & Templates",
    href: "/admin/roles",
    icon: <ShieldCheck className="size-4" />,
  },
  {
    label: "Permissions",
    href: "/admin/permissions",
    icon: <KeyRound className="size-4" />,
  },
  {
    label: "Add New Post",
    href: "/admin/articles/create",
    icon: <FilePlus2 className="size-4" />,
  },
  {
    label: "All Posts",
    href: "/admin/articles",
    icon: <FileText className="size-4" />,
  },
  {
    label: "Homepage Layout",
    href: "/admin/homepage",
    icon: <LayoutTemplate className="size-4" />,
  },
  {
    label: "Visual Builder",
    href: "/admin/builder",
    icon: <MousePointer2 className="size-4" />,
  },
  {
    label: "Menus",
    href: "/admin/menus",
    icon: <MenuIcon className="size-4" />,
  },
  {
    label: "Pages",
    href: "/admin/pages",
    icon: <FileStack className="size-4" />,
  },
  {
    label: "Ads",
    href: "/admin/ads",
    icon: <Megaphone className="size-4" />,
  },
  {
    label: "Extensions",
    href: "/admin/extensions",
    icon: <Puzzle className="size-4" />,
  },
  {
    label: "Subscription & Billing",
    href: "/admin/billing",
    icon: <WalletCards className="size-4" />,
  },
  {
    label: "Categories",
    href: "/admin/categories",
    icon: <FolderTree className="size-4" />,
  },
  {
    label: "Media Library",
    href: "/admin/media",
    icon: <ImageIcon className="size-4" />,
  },
  {
    label: "SEO",
    href: "/admin/seo",
    icon: <Globe className="size-4" />,
  },
  {
    label: "Settings",
    href: "/admin/settings",
    icon: <Settings className="size-4" />,
  },
  {
    label: "Activity Logs",
    href: "/admin/activity-logs",
    icon: <FileClock className="size-4" />,
  },
];

export default function TenantAdminLayout({
  children,
}: {
  children: ReactNode;
}) {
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
        ctx.activeTenant.role !== "OWNER" &&
        ctx.activeTenant.role !== "ADMIN"
      ) {
        router.replace("/editor/dashboard");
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

  if (loading || !session || !session.activeTenant) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-5 animate-spin text-blue-600" />
          <span>Verifying Tenant Admin workspace...</span>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceProvider value={{ session, refreshSession: loadSession }}>
      <DashboardShell
        roleLabel="Tenant Admin"
        tenantName={session.activeTenant.tenantName}
        tenantDomain={session.activeTenant.primaryDomain}
        userName={session.user.name}
        userEmail={session.user.email}
        canSwitchTenant={session.availableTenants.length > 1}
        navItems={TENANT_ADMIN_NAV}
      >
        {children}
      </DashboardShell>
    </WorkspaceProvider>
  );
}
