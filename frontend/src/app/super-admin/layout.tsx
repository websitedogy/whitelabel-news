"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/native-auth";
import {
  Activity,
  Building2,
  CreditCard,
  FileClock,
  Globe,
  HardDrive,
  Layers,
  LayoutDashboard,
  Loader2,
  Puzzle,
  Receipt,
  Settings,
  UserCog,
  Users,
} from "lucide-react";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { WorkspaceProvider } from "@/components/dashboard/workspace-context";
import { apiFetch } from "@/lib/api-client";
import type { SessionContextResponse } from "@/lib/auth-routing";

const SUPER_ADMIN_NAV = [
  {
    label: "Overview",
    href: "/super-admin/dashboard",
    icon: <LayoutDashboard className="size-4" />,
  },
  {
    label: "Tenants",
    href: "/super-admin/tenants",
    icon: <Building2 className="size-4" />,
  },
  {
    label: "Tenant Admins",
    href: "/super-admin/tenant-admins",
    icon: <UserCog className="size-4" />,
  },
  {
    label: "Platform Users",
    href: "/super-admin/users",
    icon: <Users className="size-4" />,
  },
  {
    label: "Plans",
    href: "/super-admin/plans",
    icon: <Layers className="size-4" />,
  },
  {
    label: "Addons",
    href: "/super-admin/addons",
    icon: <Puzzle className="size-4" />,
  },
  {
    label: "Subscriptions",
    href: "/super-admin/subscriptions",
    icon: <Receipt className="size-4" />,
  },
  {
    label: "Billing & Payments",
    href: "/super-admin/billing",
    icon: <CreditCard className="size-4" />,
  },
  {
    label: "Domains",
    href: "/super-admin/domains",
    icon: <Globe className="size-4" />,
  },
  {
    label: "Storage & Usage",
    href: "/super-admin/storage",
    icon: <HardDrive className="size-4" />,
  },
  {
    label: "Audit Logs",
    href: "/super-admin/audit-logs",
    icon: <FileClock className="size-4" />,
  },
  {
    label: "System Health",
    href: "/super-admin/system-health",
    icon: <Activity className="size-4" />,
  },
  {
    label: "Platform Settings",
    href: "/super-admin/settings",
    icon: <Settings className="size-4" />,
  },
];

export default function SuperAdminLayout({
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
      if (ctx.dashboardType !== "PLATFORM_SUPER_ADMIN") {
        router.replace(ctx.redirectTo);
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

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-5 animate-spin text-[#2563EB]" />
          <span>Verifying Platform Super Admin authorization...</span>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceProvider value={{ session, refreshSession: loadSession }}>
      <DashboardShell
        roleLabel="Platform Super Admin"
        tenantName="Platform Control Center"
        tenantDomain="Enterprise SaaS Operations"
        userName={session.user.name}
        userEmail={session.user.email}
        navItems={SUPER_ADMIN_NAV}
      >
        {children}
      </DashboardShell>
    </WorkspaceProvider>
  );
}
