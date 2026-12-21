ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'PENDING_PAYMENT';

ALTER TABLE "Plan"
  ADD COLUMN "pageBuilderLevel" TEXT NOT NULL DEFAULT 'ADVANCED'
    CHECK ("pageBuilderLevel" IN ('BASIC', 'ADVANCED')),
  ADD COLUMN "analyticsLevel" TEXT NOT NULL DEFAULT 'ADVANCED'
    CHECK ("analyticsLevel" IN ('BASIC', 'ADVANCED')),
  ADD COLUMN "customBrandingEnabled" BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE "Plan"
  ADD COLUMN IF NOT EXISTS "customDomainSupport" BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE "Plan" SET
  "customDomainSupport" = CASE WHEN slug = 'free' THEN FALSE ELSE TRUE END,
  "pageBuilderLevel" = CASE WHEN slug IN ('professional', 'enterprise')
    THEN 'ADVANCED' ELSE 'BASIC' END,
  "analyticsLevel" = CASE WHEN slug IN ('professional', 'enterprise')
    THEN 'ADVANCED' ELSE 'BASIC' END,
  "customBrandingEnabled" = slug <> 'free'
WHERE slug IN ('free', 'starter', 'professional', 'enterprise');

ALTER TABLE "TenantSubscription"
  ADD COLUMN "gracePeriodEndsAt" TIMESTAMP(3),
  ADD COLUMN "pendingPlanId" TEXT,
  ADD COLUMN "pendingBillingCycle" "BillingCycle",
  ADD COLUMN "billingSuspendedTenant" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "replacedBySubscriptionId" TEXT,
  ADD COLUMN "effectiveMonthlyPrice" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "effectiveAnnualPrice" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "effectiveCurrency" TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN "pendingMonthlyPrice" INTEGER,
  ADD COLUMN "pendingAnnualPrice" INTEGER,
  ADD COLUMN "pendingCurrency" TEXT;

UPDATE "TenantSubscription" s SET
  "effectiveMonthlyPrice" = p."monthlyPrice",
  "effectiveAnnualPrice" = p."annualPrice",
  "effectiveCurrency" = p.currency
FROM "Plan" p WHERE p.id = s."planId";

ALTER TABLE "TenantSubscription"
  ADD CONSTRAINT "TenantSubscription_pendingPlanId_fkey"
  FOREIGN KEY ("pendingPlanId") REFERENCES "Plan"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TenantSubscription"
  ADD CONSTRAINT "TenantSubscription_replacedBySubscriptionId_fkey"
  FOREIGN KEY ("replacedBySubscriptionId") REFERENCES "TenantSubscription"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "TenantSubscription_status_gracePeriodEndsAt_idx"
  ON "TenantSubscription"("status", "gracePeriodEndsAt");
CREATE INDEX "TenantSubscription_status_currentPeriodEnd_idx"
  ON "TenantSubscription"("status", "currentPeriodEnd");
CREATE INDEX "TenantSubscription_replacedBySubscriptionId_idx"
  ON "TenantSubscription"("replacedBySubscriptionId");

CREATE TABLE "RazorpayBillingPlan" (
  "id" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "billingCycle" "BillingCycle" NOT NULL,
  "razorpayPlanId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RazorpayBillingPlan_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RazorpayBillingPlan_planId_billingCycle_key"
    UNIQUE ("planId", "billingCycle"),
  CONSTRAINT "RazorpayBillingPlan_razorpayPlanId_key"
    UNIQUE ("razorpayPlanId"),
  CONSTRAINT "RazorpayBillingPlan_planId_fkey"
    FOREIGN KEY ("planId") REFERENCES "Plan"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'whitelabel_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "RazorpayBillingPlan"
      TO whitelabel_app;
  END IF;
END $$;
