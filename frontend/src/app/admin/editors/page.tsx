"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/native-auth";
import { Loader2, Settings2, UserPlus, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { apiFetch } from "@/lib/api-client";

interface EditorItem {
  id: string;
  kind: "MEMBERSHIP" | "INVITATION";
  email: string;
  fullName: string;
  mobileNumber: string | null;
  role: string;
  status: "ACTIVE" | "INVITED" | "SUSPENDED" | "REVOKED";
  template: { id: string; name: string; slug: string } | null;
  permissions: string[];
  acceptedAt: string | null;
  createdAt: string;
}

export default function TenantAdminEditorsPage() {
  const { getToken } = useAuth();
  const [editors, setEditors] = useState<EditorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    editor: EditorItem;
    action: "ACTIVATE" | "SUSPEND" | "REVOKE";
  } | null>(null);

  const loadEditors = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const rows = await apiFetch<EditorItem[]>("/v1/admin/editors", { token });
      setEditors(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load editors.");
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadEditors();
  }, [loadEditors]);

  async function handleConfirmStatus() {
    if (!confirmState) {
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/admin/editors/${confirmState.editor.id}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ action: confirmState.action }),
      });
      setSuccess(
        `Editor ${confirmState.editor.email} updated (${confirmState.action}).`,
      );
      setConfirmState(null);
      await loadEditors();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update editor status.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Editors</h1>
          <p className="text-sm text-muted-foreground">
            Manage tenant editors, invitation verification status, and granular permission access.
          </p>
        </div>
        <Link href="/admin/editors/create">
          <Button className="bg-blue-600 text-white hover:bg-blue-700">
            <UserPlus className="mr-1.5 size-4" />
            Create Editor
          </Button>
        </Link>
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
            <Users className="size-4 text-blue-600" />
            Tenant Editors ({editors.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-blue-600" />
              Loading editors...
            </div>
          ) : editors.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-muted-foreground">
                No editors have been invited to this tenant yet.
              </p>
              <Link href="/admin/editors/create" className="mt-3 inline-block">
                <Button size="sm" variant="outline">
                  Invite First Editor
                </Button>
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-3 pr-4">Editor</th>
                    <th className="py-3 pr-4">Template</th>
                    <th className="py-3 pr-4">Permissions</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {editors.map((editor) => (
                    <tr key={editor.id}>
                      <td className="py-3 pr-4">
                        <p className="font-medium">{editor.fullName}</p>
                        <p className="text-xs text-muted-foreground">
                          {editor.email}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        {editor.template ? editor.template.name : "Custom"}
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <Badge variant="outline">
                          {editor.permissions.length} assigned
                        </Badge>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge
                          className={
                            editor.status === "ACTIVE"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : editor.status === "INVITED"
                                ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                                : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                          }
                        >
                          {editor.status}
                        </Badge>
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Link href={`/admin/editors/${editor.id}`}>
                            <Button size="sm" variant="outline">
                              <Settings2 className="mr-1 size-3.5" />
                              Manage
                            </Button>
                          </Link>
                          {editor.status === "ACTIVE" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setConfirmState({ editor, action: "SUSPEND" })
                              }
                            >
                              Suspend
                            </Button>
                          ) : editor.status === "SUSPENDED" ? (
                            <Button
                              size="sm"
                              onClick={() =>
                                setConfirmState({ editor, action: "ACTIVATE" })
                              }
                            >
                              Activate
                            </Button>
                          ) : null}
                          {editor.status !== "REVOKED" ? (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() =>
                                setConfirmState({ editor, action: "REVOKE" })
                              }
                            >
                              Revoke
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={
          confirmState
            ? `${confirmState.action} ${confirmState.editor.fullName}?`
            : ""
        }
        description={
          confirmState?.action === "REVOKE"
            ? "Revoking access deletes all assigned editor permissions and cancels pending invitations for this tenant immediately."
            : confirmState?.action === "SUSPEND"
              ? "Suspending this editor blocks all tenant dashboard and API access immediately."
              : "Reactivating restores editor access with previously assigned permissions."
        }
        confirmLabel={
          confirmState?.action === "ACTIVATE"
            ? "Activate Editor"
            : confirmState?.action === "SUSPEND"
              ? "Suspend Editor"
              : "Revoke Access"
        }
        variant={confirmState?.action === "ACTIVATE" ? "primary" : "danger"}
        loading={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => void handleConfirmStatus()}
      />
    </div>
  );
}
