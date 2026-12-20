"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Puzzle, X } from "lucide-react";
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

interface PlatformAddon {
  id: string;
  name: string;
  description: string;
  category: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
}

export default function SuperAdminAddonsPage() {
  const { getToken } = useAuth();
  const [addons, setAddons] = useState<PlatformAddon[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAddons = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      setAddons(await apiFetch<PlatformAddon[]>("/v1/super-admin/addons", { token }));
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

  async function setApproval(addon: PlatformAddon, status: PlatformAddon["status"]) {
    setSavingId(addon.id);
    setError(null);
    try {
      const token = await getToken();
      const updated = await apiFetch<PlatformAddon>(
        `/v1/super-admin/addons/${addon.id}/approval`,
        { method: "PATCH", token, body: JSON.stringify({ status }) },
      );
      setAddons((current) => current.map((item) => item.id === addon.id ? updated : item));
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update addon approval.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Platform Addons</h1>
        <p className="text-sm text-muted-foreground">
          Approve built-in integrations before assigning them to subscription plans.
        </p>
      </div>
      {error ? <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
      {loading ? (
        <Card><CardContent className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading addons...</CardContent></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {addons.map((addon) => (
            <Card key={addon.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <CardTitle className="flex items-center gap-2 text-base"><Puzzle className="size-4 text-blue-600" />{addon.name}</CardTitle>
                    <CardDescription>{addon.category}</CardDescription>
                  </div>
                  <Badge variant={addon.status === "APPROVED" ? "default" : "secondary"}>{addon.status}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-muted-foreground">{addon.description}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" disabled={savingId === addon.id || addon.status === "APPROVED"} onClick={() => void setApproval(addon, "APPROVED")}>
                    {savingId === addon.id ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Check className="mr-2 size-4" />}Approve
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={savingId === addon.id || addon.status === "REJECTED"} onClick={() => void setApproval(addon, "REJECTED")}>
                    <X className="mr-2 size-4" />Reject
                  </Button>
                  {addon.status !== "PENDING" ? (
                    <Button type="button" size="sm" variant="ghost" disabled={savingId === addon.id} onClick={() => void setApproval(addon, "PENDING")}>Reset</Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
