"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/native-auth";
import { Loader2, PlusCircle, ShieldCheck } from "lucide-react";
import {
  PermissionMatrix,
  type CatalogPermission,
  type RoleTemplateSummary,
} from "@/components/permissions/permission-matrix";
import { Badge } from "@/components/ui/badge";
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

export default function TenantAdminRolesPage() {
  const { getToken } = useAuth();
  const [templates, setTemplates] = useState<RoleTemplateSummary[]>([]);
  const [catalog, setCatalog] = useState<CatalogPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([
    "articles.view",
    "profile.view",
  ]);

  const loadRoles = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await apiFetch<{
        permissions: CatalogPermission[];
        templates: RoleTemplateSummary[];
      }>("/v1/admin/permissions/catalog", { token });
      setCatalog(res.permissions);
      setTemplates(res.templates);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load role templates.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  async function handleCreateTemplate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch("/v1/admin/roles", {
        method: "POST",
        token,
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || undefined,
          permissions: selectedPermissions,
        }),
      });
      setSuccess(`Custom role template "${name.trim()}" created.`);
      setName("");
      setDescription("");
      await loadRoles();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create role template.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Roles & Permission Templates
        </h1>
        <p className="text-sm text-muted-foreground">
          Built-in editorial templates plus custom tenant role combinations. Backend checks actual assigned editor permissions.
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

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-blue-600" />
            Loading role templates...
          </div>
        ) : (
          templates.map((tpl) => (
            <Card
              key={tpl.id}
              className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ShieldCheck className="size-4 text-blue-600" />
                    {tpl.name}
                  </CardTitle>
                  <Badge variant="outline">
                    {tpl.isSystem ? "Default" : "Custom"}
                  </Badge>
                </div>
                <CardDescription>
                  {tpl.description || "Custom tenant permission preset."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <p className="font-medium text-foreground">
                  {tpl.permissions.length} permissions · {tpl.memberCount ?? 0} assigned
                </p>
                <div className="flex flex-wrap gap-1">
                  {tpl.permissions.slice(0, 6).map((key) => (
                    <Badge
                      key={key}
                      variant="outline"
                      className="font-mono text-[10px]"
                    >
                      {key}
                    </Badge>
                  ))}
                  {tpl.permissions.length > 6 ? (
                    <Badge variant="outline" className="text-[10px]">
                      +{tpl.permissions.length - 6} more
                    </Badge>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <PlusCircle className="size-4 text-blue-600" />
            Create Custom Role Template
          </CardTitle>
          <CardDescription>
            Save reusable tenant-scoped permission combinations strictly within the tenant permission catalog.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateTemplate} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tpl-name">Template Name</Label>
                <Input
                  id="tpl-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Breaking News Desk"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tpl-desc">Description</Label>
                <Input
                  id="tpl-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Fast-turnaround desk editors"
                />
              </div>
            </div>

            <PermissionMatrix
              catalog={catalog}
              selected={selectedPermissions}
              onChange={setSelectedPermissions}
            />

            <Button
              type="submit"
              disabled={submitting}
              className="bg-blue-600 text-white hover:bg-blue-700"
            >
              {submitting ? "Saving Template..." : "Save Custom Role Template"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
