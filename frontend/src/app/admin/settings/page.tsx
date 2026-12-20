"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/native-auth";
import {
  Image as ImageIcon,
  Loader2,
  Save,
  Settings,
  Upload,
} from "lucide-react";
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

interface TenantSettingsResponse {
  id: string;
  name: string;
  slug: string;
  organizationName: string | null;
  primaryDomain: string | null;
  customDomain: string | null;
  contactEmail: string | null;
  logoUrl: string | null;
  status: string;
}

interface TenantLogoUploadResponse {
  key: string;
  uploadUrl: string;
  publicUrl: string;
  contentType: string;
}

const MAX_LOGO_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

export default function TenantAdminSettingsPage() {
  const { getToken } = useAuth();
  const [settings, setSettings] = useState<TenantSettingsResponse | null>(null);
  const [name, setName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const token = await getToken();
        const res = await apiFetch<TenantSettingsResponse>("/v1/admin/settings", {
          token,
        });
        if (!cancelled) {
          setSettings(res);
          setName(res.name);
          setOrganizationName(res.organizationName ?? "");
          setContactEmail(res.contactEmail ?? "");
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load settings.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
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
      const updated = await apiFetch<TenantSettingsResponse>(
        "/v1/admin/settings",
        {
          method: "PATCH",
          token,
          body: JSON.stringify({
            name: name.trim(),
            organizationName: organizationName.trim() || undefined,
            contactEmail: contactEmail.trim().toLowerCase() || undefined,
          }),
        },
      );
      setSettings(updated);
      setSuccess("Tenant workspace settings updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    setSuccess(null);
    if (!ALLOWED_LOGO_TYPES.has(file.type)) {
      setError("Choose a PNG, JPEG, WebP, or AVIF image.");
      return;
    }
    if (file.size === 0 || file.size > MAX_LOGO_SIZE_BYTES) {
      setError("Logo image must be smaller than 5 MB.");
      return;
    }

    setUploadingLogo(true);
    try {
      const token = await getToken();
      const upload = await apiFetch<TenantLogoUploadResponse>(
        "/v1/admin/settings/logo-upload",
        {
          method: "POST",
          token,
          body: JSON.stringify({
            contentType: file.type,
            fileSize: file.size,
          }),
        },
      );
      const uploadResponse = await fetch(upload.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": upload.contentType },
        body: file,
      });
      if (!uploadResponse.ok) {
        throw new Error(`Logo upload failed (${uploadResponse.status}).`);
      }

      const updated = await apiFetch<TenantSettingsResponse>(
        "/v1/admin/settings",
        {
          method: "PATCH",
          token,
          body: JSON.stringify({ logoUrl: upload.publicUrl }),
        },
      );
      setSettings(updated);
      setSuccess("Portal logo uploaded and saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload logo.");
    } finally {
      setUploadingLogo(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Tenant Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your newsroom workspace identity and administrative contact metadata.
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
            <Settings className="size-4 text-blue-600" />
            Workspace Configuration
          </CardTitle>
          <CardDescription>
            Slug: <code>{settings?.slug ?? "-"}</code> · Domain:{" "}
            <code>{settings?.customDomain ?? settings?.primaryDomain ?? "-"}</code>
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-blue-600" />
              Loading settings...
            </div>
          ) : (
            <div className="space-y-6">
              <section className="space-y-3">
                <div>
                  <Label>Portal Logo</Label>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Upload a transparent PNG or another image up to 5 MB. It
                    will appear in your public news portal header.
                  </p>
                </div>
                <div className="flex flex-col gap-4 rounded-xl border border-dashed border-slate-300 p-4 sm:flex-row sm:items-center dark:border-slate-700">
                  <div className="flex h-24 w-48 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white p-3 dark:bg-slate-950">
                    {settings?.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={settings.logoUrl}
                        alt={`${settings.name} logo`}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-muted-foreground">
                        <ImageIcon className="size-6" />
                        <span className="text-xs">No logo uploaded</span>
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <Input
                      id="tenant-logo-file"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/avif"
                      disabled={uploadingLogo}
                      className="sr-only"
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = "";
                        void handleLogoUpload(file);
                      }}
                    />
                    <label
                      htmlFor="tenant-logo-file"
                      className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white transition-colors hover:bg-blue-700 ${
                        uploadingLogo ? "pointer-events-none opacity-50" : ""
                      }`}
                    >
                      <Upload className="size-4" />
                      Choose Logo
                    </label>
                    <p className="text-xs text-muted-foreground">
                      PNG, JPEG, WebP or AVIF · max 5 MB
                    </p>
                    {uploadingLogo ? (
                      <p className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" />
                        Uploading and saving logo...
                      </p>
                    ) : null}
                  </div>
                </div>
              </section>

              <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Portal Name</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Organization Name</Label>
                  <Input
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Administrative Contact Email</Label>
                  <Input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button
                    type="submit"
                    disabled={saving || uploadingLogo}
                    className="bg-blue-600 text-white hover:bg-blue-700"
                  >
                    <Save className="mr-1.5 size-4" />
                    {saving ? "Saving..." : "Save Settings"}
                  </Button>
                </div>
              </form>
            </div>
          )}
        </CardContent>
      </Card>

    </div>
  );
}
