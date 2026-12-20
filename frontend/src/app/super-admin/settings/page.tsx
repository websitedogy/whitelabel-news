"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/native-auth";
import { Loader2, Save, Settings } from "lucide-react";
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
import { apiFetch } from "@/lib/api-client";

interface PlatformSettingsData {
  platformName: string;
  platformLogoUrl: string | null;
  supportEmail: string;
  defaultTimezone: string;
  defaultLanguage: string;
  maintenanceMode: boolean;
  registrationPolicy: "INVITE_ONLY" | "OPEN";
  defaultPlanId: string | null;
  defaultTrialDays: number;
  emailNotificationsEnabled: boolean;
}

interface PlanOption {
  id: string;
  name: string;
}

export default function SuperAdminPlatformSettingsPage() {
  const { getToken } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [platformName, setPlatformName] = useState("");
  const [platformLogoUrl, setPlatformLogoUrl] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [defaultTimezone, setDefaultTimezone] = useState("UTC");
  const [defaultLanguage, setDefaultLanguage] = useState("en");
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [registrationPolicy, setRegistrationPolicy] = useState<
    "INVITE_ONLY" | "OPEN"
  >("INVITE_ONLY");
  const [defaultPlanId, setDefaultPlanId] = useState("");
  const [defaultTrialDays, setDefaultTrialDays] = useState("14");
  const [emailNotificationsEnabled, setEmailNotificationsEnabled] =
    useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const token = await getToken();
        const [settingsRes, plansRes] = await Promise.all([
          apiFetch<PlatformSettingsData>("/v1/super-admin/settings", { token }),
          apiFetch<PlanOption[]>("/v1/super-admin/plans", { token }),
        ]);
        if (cancelled) return;
        setPlans(plansRes);
        setPlatformName(settingsRes.platformName);
        setPlatformLogoUrl(settingsRes.platformLogoUrl ?? "");
        setSupportEmail(settingsRes.supportEmail);
        setDefaultTimezone(settingsRes.defaultTimezone);
        setDefaultLanguage(settingsRes.defaultLanguage);
        setMaintenanceMode(settingsRes.maintenanceMode);
        setRegistrationPolicy(settingsRes.registrationPolicy);
        setDefaultPlanId(settingsRes.defaultPlanId ?? "");
        setDefaultTrialDays(String(settingsRes.defaultTrialDays));
        setEmailNotificationsEnabled(settingsRes.emailNotificationsEnabled);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load platform settings.",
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

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch("/v1/super-admin/settings", {
        method: "PATCH",
        token,
        body: JSON.stringify({
          platformName: platformName.trim(),
          platformLogoUrl: platformLogoUrl.trim() || null,
          supportEmail: supportEmail.trim().toLowerCase(),
          defaultTimezone: defaultTimezone.trim(),
          defaultLanguage: defaultLanguage.trim(),
          maintenanceMode,
          registrationPolicy,
          defaultPlanId: defaultPlanId || null,
          defaultTrialDays: Number(defaultTrialDays),
          emailNotificationsEnabled,
        }),
      });
      setSuccess("Platform settings saved and recorded in audit log.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save settings.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-white">
          Platform Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Global platform defaults, maintenance toggle, registration policy, and trial settings. Secret environment keys are never exposed here.
        </p>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {success}
        </div>
      ) : null}

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Settings className="size-4 text-[#2563EB]" />
            Global Governance Configuration
          </CardTitle>
          <CardDescription>
            Protected by `PLATFORM_SUPER_ADMIN` backend verification.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-[#2563EB]" />
              Loading settings...
            </div>
          ) : (
            <form
              onSubmit={handleSave}
              className="grid gap-4 sm:grid-cols-2"
            >
              <div className="space-y-1.5">
                <Label>Platform Name</Label>
                <Input
                  value={platformName}
                  onChange={(e) => setPlatformName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Support Email</Label>
                <Input
                  type="email"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Platform Logo URL (optional)</Label>
                <Input
                  value={platformLogoUrl}
                  onChange={(e) => setPlatformLogoUrl(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Default Timezone</Label>
                <Input
                  value={defaultTimezone}
                  onChange={(e) => setDefaultTimezone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Default Language</Label>
                <Input
                  value={defaultLanguage}
                  onChange={(e) => setDefaultLanguage(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Registration Policy</Label>
                <select
                  value={registrationPolicy}
                  onChange={(e) =>
                    setRegistrationPolicy(
                      e.target.value as "INVITE_ONLY" | "OPEN",
                    )
                  }
                  className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  <option value="INVITE_ONLY">Invite Only (Recommended)</option>
                  <option value="OPEN">Open Registration</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Default Subscription Plan</Label>
                <select
                  value={defaultPlanId}
                  onChange={(e) => setDefaultPlanId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  <option value="">None</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Default Trial Duration (days)</Label>
                <Input
                  type="number"
                  min={0}
                  max={90}
                  value={defaultTrialDays}
                  onChange={(e) => setDefaultTrialDays(e.target.value)}
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                  className="size-4 accent-[#2563EB]"
                />
                Maintenance Mode Enabled
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={emailNotificationsEnabled}
                  onChange={(e) =>
                    setEmailNotificationsEnabled(e.target.checked)
                  }
                  className="size-4 accent-[#2563EB]"
                />
                Email Notifications Enabled
              </label>

              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  disabled={saving}
                  className="bg-[#2563EB] text-white hover:bg-blue-700"
                >
                  <Save className="mr-1.5 size-4" />
                  {saving ? "Saving..." : "Save Platform Settings"}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
