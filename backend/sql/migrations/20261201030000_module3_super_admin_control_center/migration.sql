-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('ACTIVE', 'INACTIVE');
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'TRIAL', 'PAST_DUE', 'CANCELLED', 'EXPIRED', 'SUSPENDED');
CREATE TYPE "BillingCycle" AS ENUM ('MONTHLY', 'ANNUAL');
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED');
CREATE TYPE "DomainStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'REMOVED');
CREATE TYPE "DomainType" AS ENUM ('SUBDOMAIN', 'CUSTOM');
CREATE TYPE "RegistrationPolicy" AS ENUM ('INVITE_ONLY', 'OPEN');

-- CreateTable Plan
CREATE TABLE "Plan" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "monthlyPrice" INTEGER NOT NULL DEFAULT 0,
    "annualPrice" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "maxEditors" INTEGER NOT NULL DEFAULT 5,
    "maxStorageMb" INTEGER NOT NULL DEFAULT 5120,
    "maxArticles" INTEGER,
    "customDomainSupport" BOOLEAN NOT NULL DEFAULT false,
    "mediaUploadLimitMb" INTEGER NOT NULL DEFAULT 25,
    "features" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "status" "PlanStatus" NOT NULL DEFAULT 'ACTIVE',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable TenantSubscription
CREATE TABLE "TenantSubscription" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'TRIAL',
    "billingCycle" "BillingCycle" NOT NULL DEFAULT 'MONTHLY',
    "trialEndsAt" TIMESTAMP(3),
    "currentPeriodStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "suspendedAt" TIMESTAMP(3),
    "effectiveMaxEditors" INTEGER NOT NULL,
    "effectiveMaxStorageMb" INTEGER NOT NULL,
    "effectiveMaxArticles" INTEGER,
    "razorpaySubscriptionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable SubscriptionHistory
CREATE TABLE "SubscriptionHistory" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "previousPlanId" TEXT,
    "previousStatus" "SubscriptionStatus",
    "nextStatus" "SubscriptionStatus" NOT NULL,
    "reason" TEXT,
    "changedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable PaymentTransaction
CREATE TABLE "PaymentTransaction" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "provider" TEXT NOT NULL DEFAULT 'RAZORPAY',
    "razorpayPaymentId" TEXT,
    "razorpayOrderId" TEXT,
    "razorpayInvoiceId" TEXT,
    "invoiceNumber" TEXT,
    "referenceId" TEXT,
    "failureReason" TEXT,
    "refundStatus" TEXT,
    "refundedAmount" INTEGER NOT NULL DEFAULT 0,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable TenantDomain
CREATE TABLE "TenantDomain" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "type" "DomainType" NOT NULL DEFAULT 'CUSTOM',
    "status" "DomainStatus" NOT NULL DEFAULT 'ACTIVE',
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "verificationStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "dnsTxtHost" TEXT,
    "dnsTxtToken" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "sslStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantDomain_pkey" PRIMARY KEY ("id")
);

-- CreateTable DomainVerificationHistory
CREATE TABLE "DomainVerificationHistory" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DomainVerificationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable StorageUsageSnapshot
CREATE TABLE "StorageUsageSnapshot" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "objectCount" INTEGER NOT NULL DEFAULT 0,
    "usedBytes" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StorageUsageSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable PlatformSetting
CREATE TABLE "PlatformSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "platformName" TEXT NOT NULL DEFAULT 'White Label News SaaS',
    "platformLogoUrl" TEXT,
    "supportEmail" TEXT NOT NULL DEFAULT 'support@whitelabelnews.com',
    "defaultTimezone" TEXT NOT NULL DEFAULT 'UTC',
    "defaultLanguage" TEXT NOT NULL DEFAULT 'en',
    "maintenanceMode" BOOLEAN NOT NULL DEFAULT false,
    "registrationPolicy" "RegistrationPolicy" NOT NULL DEFAULT 'INVITE_ONLY',
    "defaultPlanId" TEXT,
    "defaultTrialDays" INTEGER NOT NULL DEFAULT 14,
    "emailNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Plan_slug_key" ON "Plan"("slug");
CREATE INDEX "TenantSubscription_tenantId_status_idx" ON "TenantSubscription"("tenantId", "status");
CREATE INDEX "TenantSubscription_planId_idx" ON "TenantSubscription"("planId");
CREATE INDEX "SubscriptionHistory_tenantId_createdAt_idx" ON "SubscriptionHistory"("tenantId", "createdAt");
CREATE INDEX "SubscriptionHistory_subscriptionId_idx" ON "SubscriptionHistory"("subscriptionId");
CREATE UNIQUE INDEX "PaymentTransaction_razorpayPaymentId_key" ON "PaymentTransaction"("razorpayPaymentId");
CREATE INDEX "PaymentTransaction_tenantId_status_idx" ON "PaymentTransaction"("tenantId", "status");
CREATE INDEX "PaymentTransaction_createdAt_idx" ON "PaymentTransaction"("createdAt");
CREATE UNIQUE INDEX "TenantDomain_domain_key" ON "TenantDomain"("domain");
CREATE INDEX "TenantDomain_tenantId_status_idx" ON "TenantDomain"("tenantId", "status");
CREATE INDEX "DomainVerificationHistory_tenantId_checkedAt_idx" ON "DomainVerificationHistory"("tenantId", "checkedAt");
CREATE INDEX "DomainVerificationHistory_domainId_idx" ON "DomainVerificationHistory"("domainId");
CREATE INDEX "StorageUsageSnapshot_tenantId_recordedAt_idx" ON "StorageUsageSnapshot"("tenantId", "recordedAt");

-- AddForeignKey
ALTER TABLE "TenantSubscription" ADD CONSTRAINT "TenantSubscription_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TenantSubscription" ADD CONSTRAINT "TenantSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SubscriptionHistory" ADD CONSTRAINT "SubscriptionHistory_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubscriptionHistory" ADD CONSTRAINT "SubscriptionHistory_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "TenantSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubscriptionHistory" ADD CONSTRAINT "SubscriptionHistory_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SubscriptionHistory" ADD CONSTRAINT "SubscriptionHistory_previousPlanId_fkey" FOREIGN KEY ("previousPlanId") REFERENCES "Plan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SubscriptionHistory" ADD CONSTRAINT "SubscriptionHistory_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "TenantSubscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TenantDomain" ADD CONSTRAINT "TenantDomain_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DomainVerificationHistory" ADD CONSTRAINT "DomainVerificationHistory_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DomainVerificationHistory" ADD CONSTRAINT "DomainVerificationHistory_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "TenantDomain"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StorageUsageSnapshot" ADD CONSTRAINT "StorageUsageSnapshot_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row-Level Security (fail-closed tenant isolation + verified PLATFORM_SUPER_ADMIN access)
ALTER TABLE "TenantSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantSubscription" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_subscription_isolation" ON "TenantSubscription"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
CREATE POLICY "tenant_subscription_platform_admin" ON "TenantSubscription"
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN')
  WITH CHECK (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

ALTER TABLE "SubscriptionHistory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SubscriptionHistory" FORCE ROW LEVEL SECURITY;
CREATE POLICY "subscription_history_isolation" ON "SubscriptionHistory"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
CREATE POLICY "subscription_history_platform_admin" ON "SubscriptionHistory"
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN')
  WITH CHECK (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

ALTER TABLE "PaymentTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PaymentTransaction" FORCE ROW LEVEL SECURITY;
CREATE POLICY "payment_transaction_isolation" ON "PaymentTransaction"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
CREATE POLICY "payment_transaction_platform_admin" ON "PaymentTransaction"
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN')
  WITH CHECK (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

ALTER TABLE "TenantDomain" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantDomain" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_domain_isolation" ON "TenantDomain"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
CREATE POLICY "tenant_domain_platform_admin" ON "TenantDomain"
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN')
  WITH CHECK (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

ALTER TABLE "DomainVerificationHistory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DomainVerificationHistory" FORCE ROW LEVEL SECURITY;
CREATE POLICY "domain_verification_history_isolation" ON "DomainVerificationHistory"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
CREATE POLICY "domain_verification_history_platform_admin" ON "DomainVerificationHistory"
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN')
  WITH CHECK (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

ALTER TABLE "StorageUsageSnapshot" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StorageUsageSnapshot" FORCE ROW LEVEL SECURITY;
CREATE POLICY "storage_usage_snapshot_isolation" ON "StorageUsageSnapshot"
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
CREATE POLICY "storage_usage_snapshot_platform_admin" ON "StorageUsageSnapshot"
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN')
  WITH CHECK (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

-- Allow verified PLATFORM_SUPER_ADMIN read access on Article for real aggregate overview counts
CREATE POLICY "article_platform_admin" ON "Article"
  FOR SELECT
  USING (current_setting('app.platform_role', true) = 'PLATFORM_SUPER_ADMIN');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'whitelabel_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      "Plan",
      "TenantSubscription",
      "SubscriptionHistory",
      "PaymentTransaction",
      "TenantDomain",
      "DomainVerificationHistory",
      "StorageUsageSnapshot",
      "PlatformSetting"
    TO whitelabel_app;
  END IF;
END $$;
