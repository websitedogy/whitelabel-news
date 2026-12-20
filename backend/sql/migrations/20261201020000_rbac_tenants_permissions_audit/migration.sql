-- CreateEnum
CREATE TYPE "PlatformRole" AS ENUM ('NONE', 'PLATFORM_SUPER_ADMIN');
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- Extend MembershipStatus safely
ALTER TYPE "MembershipStatus" ADD VALUE IF NOT EXISTS 'REVOKED';

-- AlterTable Tenant
ALTER TABLE "Tenant"
  ADD COLUMN "organizationName" TEXT,
  ADD COLUMN "primaryDomain" TEXT,
  ADD COLUMN "contactEmail" TEXT;

-- AlterTable User
ALTER TABLE "User"
  ADD COLUMN "mobileNumber" TEXT,
  ADD COLUMN "platformRole" "PlatformRole" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "suspendedAt" TIMESTAMP(3);

-- AlterTable TenantMembership
ALTER TABLE "TenantMembership"
  ALTER COLUMN "role" SET DEFAULT 'EDITOR',
  ADD COLUMN "templateId" TEXT,
  ADD COLUMN "mobileNumber" TEXT,
  ADD COLUMN "invitedAt" TIMESTAMP(3),
  ADD COLUMN "acceptedAt" TIMESTAMP(3),
  ADD COLUMN "suspendedAt" TIMESTAMP(3),
  ADD COLUMN "revokedAt" TIMESTAMP(3);

-- CreateTable Permission
CREATE TABLE "Permission" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "isTenantScoped" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable RoleTemplate
CREATE TABLE "RoleTemplate" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoleTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable RoleTemplatePermission
CREATE TABLE "RoleTemplatePermission" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "permissionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoleTemplatePermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable MembershipPermission
CREATE TABLE "MembershipPermission" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "permissionId" TEXT NOT NULL,
    "grantedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipPermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable Invitation
CREATE TABLE "Invitation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT,
    "mobileNumber" TEXT,
    "avatarUrl" TEXT,
    "role" "TenantRole" NOT NULL DEFAULT 'EDITOR',
    "templateId" TEXT,
    "permissionKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "clerkInvitationId" TEXT,
    "tokenHash" TEXT,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "invitedByUserId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable AuditLog
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "actorUserId" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Permission_key_key" ON "Permission"("key");
CREATE UNIQUE INDEX "RoleTemplate_tenantId_slug_key" ON "RoleTemplate"("tenantId", "slug");
CREATE INDEX "RoleTemplate_tenantId_idx" ON "RoleTemplate"("tenantId");
CREATE UNIQUE INDEX "RoleTemplatePermission_templateId_permissionId_key" ON "RoleTemplatePermission"("templateId", "permissionId");
CREATE INDEX "RoleTemplatePermission_tenantId_idx" ON "RoleTemplatePermission"("tenantId");
CREATE INDEX "RoleTemplatePermission_templateId_idx" ON "RoleTemplatePermission"("templateId");
CREATE UNIQUE INDEX "MembershipPermission_membershipId_permissionId_key" ON "MembershipPermission"("membershipId", "permissionId");
CREATE INDEX "MembershipPermission_tenantId_idx" ON "MembershipPermission"("tenantId");
CREATE INDEX "MembershipPermission_membershipId_idx" ON "MembershipPermission"("membershipId");
CREATE INDEX "MembershipPermission_permissionId_idx" ON "MembershipPermission"("permissionId");
CREATE INDEX "Invitation_tenantId_status_idx" ON "Invitation"("tenantId", "status");
CREATE INDEX "Invitation_email_status_idx" ON "Invitation"("email", "status");
CREATE INDEX "AuditLog_tenantId_createdAt_idx" ON "AuditLog"("tenantId", "createdAt");
CREATE INDEX "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");
CREATE INDEX "TenantMembership_templateId_idx" ON "TenantMembership"("templateId");

-- AddForeignKey
ALTER TABLE "TenantMembership" ADD CONSTRAINT "TenantMembership_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "RoleTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RoleTemplate" ADD CONSTRAINT "RoleTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoleTemplatePermission" ADD CONSTRAINT "RoleTemplatePermission_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "RoleTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoleTemplatePermission" ADD CONSTRAINT "RoleTemplatePermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipPermission" ADD CONSTRAINT "MembershipPermission_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipPermission" ADD CONSTRAINT "MembershipPermission_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "TenantMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipPermission" ADD CONSTRAINT "MembershipPermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipPermission" ADD CONSTRAINT "MembershipPermission_grantedByUserId_fkey" FOREIGN KEY ("grantedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "RoleTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Row-Level Security (fail-closed when tenant/user/platform context is unset)
ALTER TABLE "RoleTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RoleTemplate" FORCE ROW LEVEL SECURITY;
CREATE POLICY "role_template_tenant_isolation" ON "RoleTemplate"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));

ALTER TABLE "RoleTemplatePermission" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RoleTemplatePermission" FORCE ROW LEVEL SECURITY;
CREATE POLICY "role_template_permission_tenant_isolation" ON "RoleTemplatePermission"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));

ALTER TABLE "MembershipPermission" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MembershipPermission" FORCE ROW LEVEL SECURITY;
CREATE POLICY "membership_permission_tenant_isolation" ON "MembershipPermission"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));

ALTER TABLE "Invitation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Invitation" FORCE ROW LEVEL SECURITY;
CREATE POLICY "invitation_tenant_isolation" ON "Invitation"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
CREATE POLICY "invitation_email_discovery" ON "Invitation"
  FOR SELECT
  USING (
    LOWER("email") = LOWER(NULLIF(current_setting('app.current_user_email', true), ''))
    AND NULLIF(current_setting('app.current_tenant_id', true), '') IS NULL
  );
CREATE POLICY "invitation_platform_admin" ON "Invitation"
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN')
  WITH CHECK (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

-- Allow authenticated user self-membership discovery ONLY when no tenant context is active,
-- and allow verified Platform Super Admin management inside withPlatformAdminTransaction.
CREATE POLICY "tenant_membership_user_discovery" ON "TenantMembership"
  FOR SELECT
  USING (
    "userId" = NULLIF(current_setting('app.current_user_id', true), '')
    AND NULLIF(current_setting('app.current_tenant_id', true), '') IS NULL
  );
CREATE POLICY "tenant_membership_platform_admin" ON "TenantMembership"
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN')
  WITH CHECK (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" FORCE ROW LEVEL SECURITY;
CREATE POLICY "audit_log_tenant_isolation" ON "AuditLog"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
CREATE POLICY "audit_log_platform_admin" ON "AuditLog"
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN')
  WITH CHECK (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'whitelabel_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      "Permission",
      "RoleTemplate",
      "RoleTemplatePermission",
      "MembershipPermission",
      "Invitation",
      "AuditLog"
    TO whitelabel_app;
  END IF;
END $$;
