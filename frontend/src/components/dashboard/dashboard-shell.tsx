"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/native-auth";
import {
  ArrowLeftRight,
  LogOut,
  Menu,
  Newspaper,
  ShieldCheck,
  X,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface DashboardNavItem {
  label: string;
  href: string;
  icon?: ReactNode;
  badge?: string;
}

export interface DashboardShellProps {
  roleLabel: "Platform Super Admin" | "Tenant Admin" | "Tenant Editor";
  tenantName?: string | null;
  tenantDomain?: string | null;
  userName?: string | null;
  userEmail?: string | null;
  canSwitchTenant?: boolean;
  navItems: DashboardNavItem[];
  children: ReactNode;
}

export function DashboardShell({
  roleLabel,
  tenantName,
  tenantDomain,
  userName,
  userEmail,
  canSwitchTenant = false,
  navItems,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut({ redirectUrl: "/login" });
    } finally {
      setSigningOut(false);
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="border-b border-blue-100 px-4 py-4 dark:border-slate-800">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
            <Newspaper className="size-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">
              {tenantName || "White-Label News"}
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              {tenantDomain || roleLabel}
            </p>
          </div>
        </Link>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/super-admin/dashboard" &&
              item.href !== "/admin/dashboard" &&
              item.href !== "/editor/dashboard" &&
              pathname.startsWith(`${item.href}/`));

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              className={cn(
                "flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white",
              )}
            >
              <span className="flex items-center gap-2.5 truncate">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                    isActive
                      ? "bg-blue-500 text-white"
                      : "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
                  )}
                >
                  {item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-blue-100 p-3 dark:border-slate-800">
        <div className="rounded-lg bg-blue-50/70 p-3 dark:bg-slate-900">
          <p className="truncate text-xs font-semibold text-foreground">
            {userName || "Authenticated Account"}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {userEmail}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {canSwitchTenant ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => router.push("/select-tenant")}
              >
                <ArrowLeftRight className="mr-1 size-3" />
                Switch
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400"
              onClick={handleSignOut}
              disabled={signingOut}
            >
              <LogOut className="mr-1 size-3" />
              {signingOut ? "..." : "Logout"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50/70 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-blue-100 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 bg-white shadow-xl dark:bg-slate-900">
            <button
              type="button"
              aria-label="Close navigation menu"
              className="absolute right-3 top-3 rounded-md p-1 text-muted-foreground hover:bg-muted"
              onClick={() => setMobileMenuOpen(false)}
            >
              <X className="size-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-blue-100 bg-white/95 px-4 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="size-4" />
            </Button>
            <Badge className="gap-1 bg-blue-600 text-white hover:bg-blue-600">
              <ShieldCheck className="size-3" />
              {roleLabel}
            </Badge>
            {tenantName ? (
              <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
                Workspace:{" "}
                <strong className="text-foreground">{tenantName}</strong>
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
