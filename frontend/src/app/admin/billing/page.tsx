"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Loader2, WalletCards } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";

interface BillingPlan {
  id: string;
  name: string;
  currency: string;
  monthlyPrice: number;
  annualPrice: number;
  maxEditors: number;
  maxStorageMb: number;
  maxArticles: number | null;
  customDomainSupport: boolean;
  pageBuilderLevel: "BASIC" | "ADVANCED";
  analyticsLevel: "BASIC" | "ADVANCED";
  customBrandingEnabled: boolean;
  allowedThemeIds: string[];
  allowedAddonIds: string[];
}

interface TenantSubscription {
  id: string;
  planId: string;
  status: string;
  billingCycle: "MONTHLY" | "ANNUAL";
  currentPeriodEnd: string;
  gracePeriodEndsAt: string | null;
  razorpaySubscriptionId: string | null;
  effectiveMaxEditors: number;
  effectiveMaxStorageMb: number;
  effectiveMaxArticles: number | null;
  plan: BillingPlan;
  pendingPlan: BillingPlan | null;
}

interface BillingState {
  subscription: TenantSubscription | null;
  plans: BillingPlan[];
}

interface PlanChangeResult {
  checkoutUrl?: string;
  effectiveAt?: string;
  pendingPlan?: BillingPlan;
}

function priceFor(plan: BillingPlan, cycle: "MONTHLY" | "ANNUAL") {
  return cycle === "ANNUAL" ? plan.annualPrice : plan.monthlyPrice;
}

function formattedPrice(plan: BillingPlan, cycle: "MONTHLY" | "ANNUAL") {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: plan.currency || "INR",
    maximumFractionDigits: 0,
  }).format(priceFor(plan, cycle));
}

export default function TenantBillingPage() {
  const { getToken } = useAuth();
  const [billing, setBilling] = useState<BillingState | null>(null);
  const [cycle, setCycle] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  const [loading, setLoading] = useState(true);
  const [submittingPlanId, setSubmittingPlanId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const result = await apiFetch<BillingState>("/v1/admin/billing", {
        token,
      });
      setBilling(result);
      if (result.subscription) {
        setCycle(result.subscription.billingCycle);
      }
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load subscription details.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  async function changePlan(plan: BillingPlan) {
    setSubmittingPlanId(plan.id);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      const result = await apiFetch<PlanChangeResult>(
        "/v1/admin/billing/plan-change",
        {
          method: "POST",
          token,
          body: JSON.stringify({ planId: plan.id, billingCycle: cycle }),
        },
      );
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      setSuccess(
        result.effectiveAt
          ? `Plan change scheduled for ${new Date(result.effectiveAt).toLocaleDateString()}.`
          : "Subscription updated.",
      );
      await loadBilling();
    } catch (changeError) {
      setError(
        changeError instanceof Error
          ? changeError.message
          : "Could not change the subscription plan.",
      );
    } finally {
      setSubmittingPlanId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading subscription details...
      </div>
    );
  }

  const subscription = billing?.subscription ?? null;
  const currentEquivalent = subscription
    ? subscription.billingCycle === "ANNUAL"
      ? subscription.plan.annualPrice / 12
      : subscription.plan.monthlyPrice
    : 0;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Subscription & Billing</h1>
        <p className="text-sm text-muted-foreground">
          Review your plan, manage renewals, and view subscription limits.
        </p>
      </header>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}
      {success ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700"
        >
          {success}
        </p>
      ) : null}

      {subscription ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <WalletCards className="size-4 text-blue-600" />
              Current plan: {subscription.plan.name}
            </CardTitle>
            <CardDescription>
              Renews or ends{" "}
              {new Date(subscription.currentPeriodEnd).toLocaleDateString()}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Badge>{subscription.status.replaceAll("_", " ")}</Badge>
              <Badge variant="outline">{subscription.billingCycle}</Badge>
              {subscription.razorpaySubscriptionId ? (
                <Badge variant="outline">Automatic renewal enabled</Badge>
              ) : null}
            </div>
            {subscription.gracePeriodEndsAt ? (
              <p className="text-sm text-amber-700">
                Payment is past due. Resolve it by{" "}
                {new Date(subscription.gracePeriodEndsAt).toLocaleDateString()}{" "}
                to avoid tenant suspension.
              </p>
            ) : null}
            {subscription.pendingPlan ? (
              <p className="text-sm text-muted-foreground">
                {subscription.pendingPlan.name} is scheduled for the next renewal.
              </p>
            ) : null}
            <p className="text-sm text-muted-foreground">
              {subscription.effectiveMaxEditors} editors ·{" "}
              {subscription.effectiveMaxStorageMb.toLocaleString()} MB storage ·{" "}
              {subscription.effectiveMaxArticles === null
                ? "Unlimited articles"
                : `${subscription.effectiveMaxArticles.toLocaleString()} articles`}
            </p>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Available plans</h2>
          <p className="text-sm text-muted-foreground">
            Upgrades take effect after successful payment. Downgrades take effect
            at the next renewal.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          Billing cycle
          <select
            value={cycle}
            onChange={(event) =>
              setCycle(event.target.value as "MONTHLY" | "ANNUAL")
            }
            className="rounded-md border bg-background px-3 py-2"
          >
            <option value="MONTHLY">Monthly</option>
            <option value="ANNUAL">Annual</option>
          </select>
        </label>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(billing?.plans ?? []).map((plan) => {
          const current =
            subscription?.planId === plan.id &&
            subscription.billingCycle === cycle;
          const targetEquivalent =
            cycle === "ANNUAL" ? plan.annualPrice / 12 : plan.monthlyPrice;
          const isUpgrade = targetEquivalent > currentEquivalent;
          return (
            <Card key={plan.id} className={current ? "border-blue-500" : ""}>
              <CardHeader>
                <CardTitle className="text-base">{plan.name}</CardTitle>
                <CardDescription>
                  {formattedPrice(plan, cycle)} / {cycle.toLowerCase()}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-1 text-sm text-muted-foreground">
                  <li>{plan.maxEditors} editors</li>
                  <li>{plan.maxStorageMb.toLocaleString()} MB storage</li>
                  <li>
                    {plan.maxArticles === null
                      ? "Unlimited articles"
                      : `${plan.maxArticles.toLocaleString()} articles`}
                  </li>
                  <li>
                    {plan.customDomainSupport
                      ? "Custom domain included"
                      : "Platform subdomain"}
                  </li>
                  <li>{plan.allowedThemeIds.length} available themes</li>
                  <li>{plan.pageBuilderLevel.toLowerCase()} page builder</li>
                  <li>{plan.analyticsLevel.toLowerCase()} analytics</li>
                  <li>
                    {plan.customBrandingEnabled
                      ? "Custom branding"
                      : "Platform branding"}
                  </li>
                </ul>
                <Button
                  type="button"
                  className="w-full"
                  variant={current ? "outline" : "default"}
                  disabled={
                    current ||
                    submittingPlanId !== null
                  }
                  onClick={() => void changePlan(plan)}
                >
                  {submittingPlanId === plan.id ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : current ? (
                    <CheckCircle2 className="mr-2 size-4" />
                  ) : (
                    <CreditCard className="mr-2 size-4" />
                  )}
                  {current
                    ? "Current plan"
                    : isUpgrade
                      ? "Upgrade"
                      : "Schedule downgrade"}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {!billing?.plans.length ? (
        <p className="text-sm text-muted-foreground">
          No subscription plans are currently available.
        </p>
      ) : null}
    </div>
  );
}
