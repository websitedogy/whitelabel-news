"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/native-auth";
import { ArrowLeft, Loader2, UserPlus } from "lucide-react";
import Link from "next/link";
import {
  PermissionMatrix,
  type CatalogPermission,
  type RoleTemplateSummary,
} from "@/components/permissions/permission-matrix";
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

export default function CreateEditorPage() {
  const router = useRouter();
  const { getToken } = useAuth();

  const [catalog, setCatalog] = useState<CatalogPermission[]>([]);
  const [templates, setTemplates] = useState<RoleTemplateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [accountStatus, setAccountStatus] = useState<"INVITED" | "SUSPENDED">(
    "INVITED",
  );

  useEffect(() => {
    let cancelled = false;
    async function loadCatalog() {
      try {
        const token = await getToken();
        const res = await apiFetch<{
          permissions: CatalogPermission[];
          templates: RoleTemplateSummary[];
        }>("/v1/admin/permissions/catalog", { token });
        if (cancelled) {
          return;
        }
        setCatalog(res.permissions);
        setTemplates(res.templates);
        const defaultTpl =
          res.templates.find((t) => t.slug === "content-writer") ??
          res.templates[0];
        if (defaultTpl) {
          setTemplateId(defaultTpl.id);
          setSelectedPermissions(defaultTpl.permissions);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load permission catalog.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void loadCatalog();
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  function handleTemplateChange(nextTemplateId: string) {
    setTemplateId(nextTemplateId);
    const found = templates.find((t) => t.id === nextTemplateId);
    if (found) {
      setSelectedPermissions(found.permissions);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const token = await getToken();
      await apiFetch("/v1/admin/editors", {
        method: "POST",
        token,
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          mobileNumber: mobileNumber.trim() || undefined,
          avatarUrl: avatarUrl.trim() || undefined,
          templateId: templateId || undefined,
          permissions: selectedPermissions,
          accountStatus,
        }),
      });
      router.push("/admin/editors");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create editor.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-blue-600" />
        Loading permission catalog...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/admin/editors">
          <Button variant="outline" size="sm">
            <ArrowLeft className="mr-1.5 size-4" />
            Back
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Create Editor</h1>
          <p className="text-sm text-muted-foreground">
            Invite a tenant editor by email and configure granular permissions. The editor sets their own password.
          </p>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus className="size-4 text-blue-600" />
              Editor Profile & Invitation Details
            </CardTitle>
            <CardDescription>
              Invited editors remain in INVITED status until they verify their email and accept workspace access.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ed-name">Full Name</Label>
              <Input
                id="ed-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Kavya Menon"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ed-email">Email Address</Label>
              <Input
                id="ed-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="kavya@newsroom.com"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ed-mobile">Mobile Number (optional)</Label>
              <Input
                id="ed-mobile"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="+91 9876543210"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ed-avatar">Profile Image URL (optional)</Label>
              <Input
                id="ed-avatar"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://cdn.example.com/avatar.jpg"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ed-template">Assigned Role / Permission Template</Label>
              <select
                id="ed-template"
                value={templateId}
                onChange={(e) => handleTemplateChange(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name} ({tpl.permissions.length} permissions)
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ed-status">Initial Account Status</Label>
              <select
                id="ed-status"
                value={accountStatus}
                onChange={(e) =>
                  setAccountStatus(e.target.value as "INVITED" | "SUSPENDED")
                }
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              >
                <option value="INVITED">Invited (Pending Verification)</option>
                <option value="SUSPENDED">Suspended (Hold Access)</option>
              </select>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-3">
          <div>
            <h2 className="text-base font-semibold">
              Custom Permissions ({selectedPermissions.length} selected)
            </h2>
            <p className="text-xs text-muted-foreground">
              Templates prefill checkboxes as a convenience. Backend authorization strictly enforces only the saved permissions below.
            </p>
          </div>
          <PermissionMatrix
            catalog={catalog}
            selected={selectedPermissions}
            onChange={setSelectedPermissions}
          />
        </div>

        <div className="flex justify-end gap-3">
          <Link href="/admin/editors">
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </Link>
          <Button
            type="submit"
            disabled={submitting}
            className="bg-blue-600 text-white hover:bg-blue-700"
          >
            {submitting ? "Sending Invitation..." : "Create & Invite Editor"}
          </Button>
        </div>
      </form>
    </div>
  );
}
