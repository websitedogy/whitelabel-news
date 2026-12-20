"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2, Mail, RefreshCw, UserPlus } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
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

interface TenantAdminInvitation {
  id: string;
  email: string;
  fullName: string | null;
  role: string;
  status: string;
  expiresAt: string;
  createdAt: string;
}

interface TenantAdminMembership {
  id: string;
  role: string;
  status: string;
  acceptedAt: string | null;
  user: {
    id: string;
    email: string;
    name: string | null;
    lastSignInAt: string | null;
    emailVerified: boolean;
  };
}

interface OnboardingResponse {
  tenant: { id: string; name: string; status: string };
  invitations: TenantAdminInvitation[];
  admins: TenantAdminMembership[];
}

export default function TenantAdminsPage() {
  const params = useParams<{ id: string }>();
  const tenantId = params.id;
  const { getToken } = useAuth();
  const [data, setData] = useState<OnboardingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const result = await apiFetch<OnboardingResponse>(
        `/v1/super-admin/tenants/${tenantId}/onboarding`,
        { token },
      );
      setData(result);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Failed to load tenant administrators.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken, tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/super-admin/tenants/${tenantId}/admins`, {
        method: "POST",
        token,
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          mobileNumber: mobileNumber.trim() || undefined,
        }),
      });
      setNotice(`Invitation sent to ${email.trim()}.`);
      setFullName("");
      setEmail("");
      setMobileNumber("");
      await load();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Failed to send Tenant Admin invitation.",
      );
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  async function updateInvitation(
    invitationId: string,
    action: "resend" | "revoke",
  ) {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      await apiFetch(
        `/v1/super-admin/tenants/${tenantId}/admins/${invitationId}${action === "resend" ? "/resend" : ""}`,
        {
          method: action === "resend" ? "POST" : "DELETE",
          token,
        },
      );
      setNotice(action === "resend" ? "Invitation resent." : "Invitation revoked.");
      await load();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : `Unable to ${action} invitation.`,
      );
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading Tenant Admins...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href={`/super-admin/tenants/${tenantId}`}>
            <Button variant="outline" size="sm">
              <ArrowLeft className="mr-1.5 size-4" />
              Tenant
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-semibold">Tenant Admins</h1>
            <p className="text-sm text-muted-foreground">
              {data?.tenant.name} · {data?.tenant.status}
            </p>
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className="mr-1.5 size-4" />
          Refresh
        </Button>
      </div>

      {error ? <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div> : null}
      {notice ? <div role="status" className="rounded-md border bg-muted/40 p-3 text-sm">{notice}</div> : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="size-4" />
            Create Tenant Admin invitation
          </CardTitle>
          <CardDescription>
            The invitee sets their own password through first-party account setup. No password is generated or emailed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={createInvitation} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="admin-name">Full name</Label>
              <Input id="admin-name" value={fullName} onChange={(e) => setFullName(e.target.value)} required maxLength={120} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-email">Email address</Label>
              <Input id="admin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-mobile">Mobile (optional)</Label>
              <Input id="admin-mobile" value={mobileNumber} onChange={(e) => setMobileNumber(e.target.value)} maxLength={32} />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full" disabled={submitting || data?.tenant.status === "SUSPENDED"}>
                <Mail className="mr-1.5 size-4" />
                {submitting ? "Sending..." : "Send invitation"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Invitations</CardTitle>
        </CardHeader>
        <CardContent>
          {(data?.invitations.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">No Tenant Admin invitations.</p>
          ) : (
            <div className="divide-y">
              {data?.invitations.map((invitation) => (
                <div key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{invitation.fullName || invitation.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {invitation.email} · expires {new Date(invitation.expiresAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{invitation.status}</Badge>
                    {invitation.status === "PENDING" || invitation.status === "EXPIRED" ? (
                      <>
                        <Button size="sm" variant="outline" disabled={submitting} onClick={() => void updateInvitation(invitation.id, "resend")}>Resend</Button>
                        <Button size="sm" variant="destructive" disabled={submitting || invitation.status === "EXPIRED"} onClick={() => void updateInvitation(invitation.id, "revoke")}>Revoke</Button>
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Assigned Tenant Admins</CardTitle>
        </CardHeader>
        <CardContent>
          {(data?.admins.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">No administrator memberships have been created.</p>
          ) : (
            <div className="divide-y">
              {data?.admins.map((admin) => (
                <div key={admin.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{admin.user.name || admin.user.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {admin.user.email} · {admin.user.emailVerified ? "email verified" : "email not verified"}
                      {admin.user.lastSignInAt ? ` · last login ${new Date(admin.user.lastSignInAt).toLocaleString()}` : ""}
                    </p>
                  </div>
                  <Badge variant="outline">{admin.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
