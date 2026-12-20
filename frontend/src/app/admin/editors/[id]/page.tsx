"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/lib/native-auth";
import { ArrowLeft, Activity, Loader2, Save } from "lucide-react";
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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";

interface EditorDetailResponse {
  editor: {
    id: string;
    kind: "MEMBERSHIP" | "INVITATION";
    email: string;
    fullName: string;
    mobileNumber: string | null;
    status: "ACTIVE" | "INVITED" | "SUSPENDED" | "REVOKED";
    template: { id: string; name: string; slug: string } | null;
    permissions: string[];
  };
  activity: Array<{
    id: string;
    action: string;
    createdAt: string;
    actorUser?: { email: string } | null;
  }>;
}

export default function TenantAdminEditorDetailPage() {
  const params = useParams<{ id: string }>();
  const editorId = params.id;
  const { getToken } = useAuth();

  const [detail, setDetail] = useState<EditorDetailResponse | null>(null);
  const [catalog, setCatalog] = useState<CatalogPermission[]>([]);
  const [templates, setTemplates] = useState<RoleTemplateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [confirmAction, setConfirmAction] = useState<
    "ACTIVATE" | "SUSPEND" | "REVOKE" | null
  >(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const [detailRes, catRes] = await Promise.all([
        apiFetch<EditorDetailResponse>(`/v1/admin/editors/${editorId}`, {
          token,
        }),
        apiFetch<{
          permissions: CatalogPermission[];
          templates: RoleTemplateSummary[];
        }>("/v1/admin/permissions/catalog", { token }),
      ]);
      setDetail(detailRes);
      setCatalog(catRes.permissions);
      setTemplates(catRes.templates);
      setFullName(detailRes.editor.fullName);
      setMobileNumber(detailRes.editor.mobileNumber ?? "");
      setTemplateId(detailRes.editor.template?.id ?? "");
      setSelectedPermissions(detailRes.editor.permissions);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load editor details.",
      );
    } finally {
      setLoading(false);
    }
  }, [editorId, getToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function handleApplyTemplate(nextTplId: string) {
    setTemplateId(nextTplId);
    const tpl = templates.find((item) => item.id === nextTplId);
    if (tpl) {
      setSelectedPermissions(tpl.permissions);
    }
  }

  async function handleSaveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/admin/editors/${editorId}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({
          fullName: fullName.trim(),
          mobileNumber: mobileNumber.trim() || undefined,
          templateId: templateId || undefined,
        }),
      });
      setSuccess("Editor profile metadata saved.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePermissions() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/admin/editors/${editorId}/permissions`, {
        method: "PUT",
        token,
        body: JSON.stringify({
          templateId: templateId || undefined,
          permissions: selectedPermissions,
        }),
      });
      setSuccess(
        "Editor permissions saved and Redis authorization cache invalidated immediately.",
      );
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save permissions.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusConfirm() {
    if (!confirmAction) {
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/admin/editors/${editorId}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ action: confirmAction }),
      });
      setConfirmAction(null);
      setSuccess(`Editor access updated (${confirmAction}).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status.");
    } finally {
      setSaving(false);
    }
  }

  if (loading || !detail) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-blue-600" />
        Loading editor profile and permissions...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/admin/editors">
            <Button variant="outline" size="sm">
              <ArrowLeft className="mr-1.5 size-4" />
              Editors
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                {detail.editor.fullName}
              </h1>
              <Badge>{detail.editor.status}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{detail.editor.email}</p>
          </div>
        </div>

        <div className="flex gap-2">
          {detail.editor.status === "ACTIVE" ? (
            <Button
              variant="outline"
              onClick={() => setConfirmAction("SUSPEND")}
            >
              Suspend Editor
            </Button>
          ) : detail.editor.status === "SUSPENDED" ? (
            <Button onClick={() => setConfirmAction("ACTIVATE")}>
              Reactivate Editor
            </Button>
          ) : null}
          {detail.editor.status !== "REVOKED" ? (
            <Button
              variant="destructive"
              onClick={() => setConfirmAction("REVOKE")}
            >
              Revoke Access
            </Button>
          ) : null}
        </div>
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
          <CardTitle className="text-base">Profile Information</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Full Name</Label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Mobile Number</Label>
              <Input
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" variant="outline" disabled={saving}>
                <Save className="mr-1.5 size-4" />
                Save Profile Details
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Assigned Permissions</CardTitle>
            <CardDescription>
              Apply a role template as a starting point or customize individual permissions. Changes take effect immediately.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={templateId}
              onChange={(e) => handleApplyTemplate(e.target.value)}
              className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm"
            >
              <option value="">Custom Permissions</option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </select>
            <Button
              type="button"
              onClick={() => void handleSavePermissions()}
              disabled={saving}
              className="bg-blue-600 text-white hover:bg-blue-700"
            >
              Save Permissions ({selectedPermissions.length})
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <PermissionMatrix
            catalog={catalog}
            selected={selectedPermissions}
            onChange={setSelectedPermissions}
          />
        </CardContent>
      </Card>

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="size-4 text-blue-600" />
            Editor Activity Logs
          </CardTitle>
        </CardHeader>
        <CardContent>
          {detail.activity.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              No activity recorded for this editor yet.
            </p>
          ) : (
            <div className="divide-y divide-border text-sm">
              {detail.activity.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <Badge variant="outline" className="font-mono text-xs">
                      {item.action}
                    </Badge>
                    <span className="ml-2 text-xs text-muted-foreground">
                      by {item.actorUser?.email ?? "System"}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={`Confirm ${confirmAction} for ${detail.editor.email}?`}
        description="This change immediately updates authorization in PostgreSQL and invalidates Redis permission cache."
        confirmLabel={confirmAction ?? "Confirm"}
        variant={confirmAction === "ACTIVATE" ? "primary" : "danger"}
        loading={saving}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void handleStatusConfirm()}
      />
    </div>
  );
}
