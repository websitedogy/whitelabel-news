"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Puzzle, Save } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AddonField {
  key: string;
  label: string;
  type: "text" | "url" | "boolean";
  placeholder?: string;
  maxLength?: number;
}

interface TenantAddon {
  id: string;
  name: string;
  description: string;
  category: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  planAllowed: boolean;
  requestedEnabled: boolean;
  enabled: boolean;
  config: Record<string, string | boolean>;
  fields: AddonField[];
  configurationError: boolean;
}

export default function TenantAdminExtensionsPage() {
  const { getToken } = useAuth();
  const [addons, setAddons] = useState<TenantAddon[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAddons = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      setAddons(await apiFetch<TenantAddon[]>("/v1/admin/addons", { token }));
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load addons.");
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadAddons();
  }, [loadAddons]);

  function updateAddon(id: string, update: Partial<TenantAddon>) {
    setAddons((current) => current.map((addon) => addon.id === id ? { ...addon, ...update } : addon));
  }

  async function saveAddon(addon: TenantAddon) {
    setSavingId(addon.id);
    setError(null);
    try {
      const token = await getToken();
      const updated = await apiFetch<TenantAddon>(`/v1/admin/addons/${addon.id}`, {
        method: "PUT",
        token,
        body: JSON.stringify({ enabled: addon.requestedEnabled, config: addon.config }),
      });
      setAddons((current) => current.map((item) => item.id === addon.id ? updated : item));
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save addon settings.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Extensions & Addons</h1>
        <p className="text-sm text-muted-foreground">Configure built-in integrations available to your subscription. Arbitrary code is not supported.</p>
      </div>
      {error ? <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
      {loading ? (
        <Card><CardContent className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading addons...</CardContent></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {addons.map((addon) => {
            const toggleDisabled = !addon.planAllowed || addon.status !== "APPROVED";
            return (
              <Card key={addon.id}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base"><Puzzle className="size-4 text-blue-600" />{addon.name}</CardTitle>
                  <CardDescription>{addon.category} · {addon.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-muted px-2.5 py-1">Approval: {addon.status}</span>
                    <span className="rounded-full bg-muted px-2.5 py-1">Plan: {addon.planAllowed ? "Included" : "Not included"}</span>
                    {addon.configurationError ? <span className="rounded-full bg-destructive/10 px-2.5 py-1 text-destructive">Configuration needs attention</span> : null}
                  </div>
                  {addon.fields.map((field) => (
                    <label key={field.key} className="block space-y-1.5 text-sm">
                      <span>{field.label}</span>
                      {field.type === "boolean" ? (
                        <input
                          type="checkbox"
                          checked={addon.config[field.key] === true}
                          onChange={(event) => updateAddon(addon.id, { config: { ...addon.config, [field.key]: event.target.checked } })}
                        />
                      ) : (
                        <input
                          type={field.type}
                          maxLength={field.maxLength}
                          placeholder={field.placeholder}
                          value={typeof addon.config[field.key] === "string" ? addon.config[field.key] as string : ""}
                          onChange={(event) => updateAddon(addon.id, { config: { ...addon.config, [field.key]: event.target.value } })}
                          className="w-full rounded-md border bg-background px-3 py-2"
                        />
                      )}
                    </label>
                  ))}
                  <div className="flex items-center justify-between gap-3 border-t pt-3">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={addon.requestedEnabled}
                        disabled={toggleDisabled && !addon.requestedEnabled}
                        onChange={(event) => updateAddon(addon.id, { requestedEnabled: event.target.checked })}
                      />
                      Enable addon
                    </label>
                    <Button type="button" size="sm" onClick={() => void saveAddon(addon)} disabled={savingId === addon.id}>
                      {savingId === addon.id ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}Save
                    </Button>
                  </div>
                  {!addon.planAllowed ? <p className="text-xs text-muted-foreground">Ask your platform administrator about plan availability.</p> : null}
                  {addon.status !== "APPROVED" ? <p className="text-xs text-muted-foreground">This addon must be approved by the platform administrator first.</p> : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
