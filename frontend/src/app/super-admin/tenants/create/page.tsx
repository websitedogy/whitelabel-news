"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Loader2, PlusCircle } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface OnboardingConfig {
  plans: Array<{
    id: string;
    name: string;
    isDefault: boolean;
  }>;
}

export default function CreateTenantPage() {
  const router = useRouter();
  const { getToken } = useAuth();
  const [config, setConfig] = useState<OnboardingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [customDomain, setCustomDomain] = useState("");
  const [routingMethod, setRoutingMethod] = useState<"CNAME" | "APEX">("APEX");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [adminName, setAdminName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [description, setDescription] = useState("");
  const [planId, setPlanId] = useState("");
  const [trialDays, setTrialDays] = useState("14");
  const [initialStatus, setInitialStatus] = useState<
    "PENDING_ONBOARDING" | "SUSPENDED"
  >("PENDING_ONBOARDING");

  function handleNameChange(value: string) {
    setName(value);
    if (!slugTouched) {
      const autoSlug = value
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 63);
      setSlug(autoSlug);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const token = await getToken();
        const result = await apiFetch<OnboardingConfig>(
          "/v1/super-admin/tenant-onboarding/config",
          { token },
        );
        if (cancelled) return;
        setConfig(result);
        const defaultPlan =
          result.plans.find((plan) => plan.isDefault) ?? result.plans[0];
        if (defaultPlan) setPlanId(defaultPlan.id);
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load tenant onboarding configuration.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!planId) {
      setError("Create or activate a subscription plan before onboarding.");
      return;
    }
    setSubmitting(true);
    try {
      const token = await getToken();
      const normalizedAdminEmail = adminEmail.trim().toLowerCase();
      const created = await apiFetch<{ tenant: { id: string } }>(
        "/v1/super-admin/tenants",
        {
          method: "POST",
          token,
          body: JSON.stringify({
            name: name.trim(),
            slug: slug.trim(),
            customDomain: customDomain.trim().toLowerCase(),
            customDomainRoutingMethod: routingMethod,
            adminEmail: normalizedAdminEmail,
            adminPassword,
            adminName: adminName.trim() || undefined,
            organizationName: organizationName.trim() || undefined,
            contactPersonName: adminName.trim() || undefined,
            contactEmail: normalizedAdminEmail,
            contactPhone: contactPhone.trim() || undefined,
            logoUrl: logoUrl.trim() || undefined,
            description: description.trim() || undefined,
            planId,
            trialDays: Number(trialDays),
            initialStatus,
          }),
        },
      );
      router.push(`/super-admin/tenants/${created.tenant.id}`);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Failed to create tenant.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading provisioning settings...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/super-admin/tenants">
          <Button variant="outline" size="sm">
            <ArrowLeft className="mr-1.5 size-4" />
            Tenants
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Create Tenant
          </h1>
          <p className="text-sm text-muted-foreground">
            Configure the organization, domain, and initial plan. Tenant access
            stays pending until routing is verified.
          </p>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Tenant &amp; Domain</CardTitle>
            <CardDescription>
              Enter the tenant name, slug, and custom domain. Ownership TXT and
              DNS routing challenges are generated automatically.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tenant-name">Tenant name</Label>
              <Input
                id="tenant-name"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Daily Chronicle"
                required
                maxLength={120}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tenant-slug">Tenant slug</Label>
              <Input
                id="tenant-slug"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase());
                }}
                placeholder="daily-chronicle"
                pattern="[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
                required
                maxLength={63}
                autoCapitalize="none"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="custom-domain">Domain name</Label>
              <Input
                id="custom-domain"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                placeholder="publisher.com"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="routing-method">Root DNS routing</Label>
              <select
                id="routing-method"
                value={routingMethod}
                onChange={(e) =>
                  setRoutingMethod(e.target.value as "CNAME" | "APEX")
                }
                className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="APEX">Configured A/AAAA records</option>
                <option value="CNAME">
                  Configured CNAME (if provider supports apex)
                </option>
              </select>
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">
              A separate www alias and DNS ownership challenge are created
              automatically. Public portal access activates after DNS and TLS
              verification succeed.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tenant Admin Account</CardTitle>
            <CardDescription>
              Provision the Tenant Admin login credentials so the admin can sign
              in immediately with email and password.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="admin-email">Admin email (username)</Label>
              <Input
                id="admin-email"
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@publisher.com"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-password">Password</Label>
              <div className="relative">
                <Input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  minLength={8}
                  maxLength={128}
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-name">Admin name (optional)</Label>
              <Input
                id="admin-name"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Chief Editor / Admin"
                maxLength={120}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tenant-org">Organization name (optional)</Label>
              <Input
                id="tenant-org"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                placeholder="Defaults to tenant name"
                maxLength={160}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Plan &amp; Optional Metadata</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="plan">Initial plan</Label>
              <select
                id="plan"
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
                required
                className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="">Select a plan</option>
                {config?.plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name}
                  </option>
                ))}
              </select>
              {config?.plans.length === 0 ? (
                <p className="text-xs text-destructive">
                  No active plans are configured.
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trial-days">Trial duration (days)</Label>
              <Input
                id="trial-days"
                type="number"
                min={0}
                max={3650}
                value={trialDays}
                onChange={(e) => setTrialDays(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="initial-status">Initial tenant status</Label>
              <select
                id="initial-status"
                value={initialStatus}
                onChange={(e) =>
                  setInitialStatus(
                    e.target.value as "PENDING_ONBOARDING" | "SUSPENDED",
                  )
                }
                className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="PENDING_ONBOARDING">Pending onboarding</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contact-phone">Contact phone (optional)</Label>
              <Input
                id="contact-phone"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                maxLength={32}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="tenant-logo">
                Organization logo URL (optional)
              </Label>
              <Input
                id="tenant-logo"
                type="url"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>
            <div className="space-y-1.5 sm:col-span-3">
              <Label htmlFor="tenant-description">Description (optional)</Label>
              <textarea
                id="tenant-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={2000}
                rows={2}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Link href="/super-admin/tenants">
            <Button type="button" variant="outline">Cancel</Button>
          </Link>
          <Button type="submit" disabled={submitting || !config?.plans.length}>
            {submitting ? <Loader2 className="mr-2 size-4 animate-spin" /> : <PlusCircle className="mr-2 size-4" />}
            Create tenant
          </Button>
        </div>
      </form>
    </div>
  );
}
