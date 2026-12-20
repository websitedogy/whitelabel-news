export type DashboardType =
  | "PLATFORM_SUPER_ADMIN"
  | "TENANT_ADMIN"
  | "TENANT_EDITOR"
  | "SELECT_TENANT"
  | "UNPROVISIONED";

export interface TenantChoice {
  membershipId: string;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  organizationName: string | null;
  primaryDomain: string | null;
  role: "OWNER" | "ADMIN" | "EDITOR" | "AUTHOR" | "VIEWER";
  dashboardPath: string;
}

export interface SessionContextResponse {
  user: {
    id: string;
    email: string;
    name: string | null;
    firstName: string | null;
    lastName: string | null;
    avatarUrl: string | null;
    platformRole: "NONE" | "PLATFORM_SUPER_ADMIN";
    status: "ACTIVE" | "SUSPENDED";
  };
  dashboardType: DashboardType;
  redirectTo: string;
  requiresTenantSelection: boolean;
  activeTenant: TenantChoice | null;
  permissions: string[];
  availableTenants: TenantChoice[];
}

export function resolveDashboardRedirect(context: {
  platformRole: "NONE" | "PLATFORM_SUPER_ADMIN";
  userStatus: "ACTIVE" | "SUSPENDED";
  memberships: Array<{ role: string }>;
}): { dashboardType: DashboardType; redirectTo: string } {
  if (context.userStatus === "SUSPENDED") {
    return { dashboardType: "UNPROVISIONED", redirectTo: "/access-denied" };
  }

  if (context.platformRole === "PLATFORM_SUPER_ADMIN") {
    return {
      dashboardType: "PLATFORM_SUPER_ADMIN",
      redirectTo: "/super-admin/dashboard",
    };
  }

  const eligible = context.memberships.filter((m) =>
    ["OWNER", "ADMIN", "EDITOR"].includes(m.role),
  );

  if (eligible.length === 0) {
    return { dashboardType: "UNPROVISIONED", redirectTo: "/access-denied" };
  }

  if (eligible.length > 1) {
    return { dashboardType: "SELECT_TENANT", redirectTo: "/select-tenant" };
  }

  const role = eligible[0].role;
  if (role === "OWNER" || role === "ADMIN") {
    return { dashboardType: "TENANT_ADMIN", redirectTo: "/admin/dashboard" };
  }

  return { dashboardType: "TENANT_EDITOR", redirectTo: "/editor/dashboard" };
}

export function hasAnyPermission(
  assignedPermissions: readonly string[],
  requiredAny: readonly string[],
): boolean {
  if (requiredAny.length === 0) {
    return true;
  }
  const set = new Set(assignedPermissions);
  return requiredAny.some((perm) => set.has(perm));
}

export function hasPermission(
  assignedPermissions: readonly string[],
  permissionKey: string,
): boolean {
  return assignedPermissions.includes(permissionKey);
}
