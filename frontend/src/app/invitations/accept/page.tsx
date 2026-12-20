"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, MailCheck } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface InvitationPreview {
  email: string;
  fullName: string | null;
  role: string;
  expiresAt: string;
  emailVerified: boolean;
  tenant: { id: string; name: string; slug: string; status: string };
}

function InvitationAcceptanceForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const tokenValue = searchParams.get("token") ?? "";
  const returnPath = useMemo(
    () => `/invitations/accept?token=${encodeURIComponent(tokenValue)}`,
    [tokenValue],
  );
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [invitation, setInvitation] = useState<InvitationPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!isLoaded || !isSignedIn || !tokenValue) return;
      setLoading(true);
      setError(null);
      try {
        const accessToken = await getToken();
        const result = await apiFetch<InvitationPreview>(
          `/v1/auth/invitations/${encodeURIComponent(tokenValue)}`,
          { token: accessToken },
        );
        if (!cancelled) setInvitation(result);
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to verify this invitation.",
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
  }, [getToken, isLoaded, isSignedIn, tokenValue]);

  async function accept() {
    setSubmitting(true);
    setError(null);
    try {
      const accessToken = await getToken();
      const result = await apiFetch<{ redirectTo: string }>(
        "/v1/auth/invitations/accept",
        {
          method: "POST",
          token: accessToken,
          body: JSON.stringify({ token: tokenValue }),
        },
      );
      router.replace(result.redirectTo);
    } catch (acceptError) {
      setError(
        acceptError instanceof Error
          ? acceptError.message
          : "Unable to accept this invitation.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const loginUrl = `/login?redirect_url=${encodeURIComponent(returnPath)}`;
  const signupUrl = `/signup?redirect_url=${encodeURIComponent(returnPath)}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MailCheck className="size-5" />
          Accept Tenant Admin invitation
        </CardTitle>
        <CardDescription>
          Invitation access is verified against the signed-in, verified email address.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!tokenValue ? (
          <p role="alert" className="text-sm text-destructive">
            Invitation token is missing.
          </p>
        ) : !isLoaded ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Checking your account...
          </div>
        ) : !isSignedIn ? (
          <div className="space-y-3 text-sm">
            <p>Sign in with the email address that received this invitation, or create an account using that address.</p>
            <div className="flex flex-wrap gap-2">
              <Link href={loginUrl}>
                <Button>Sign in</Button>
              </Link>
              <Link href={signupUrl}>
                <Button variant="outline">Create account</Button>
              </Link>
            </div>
          </div>
        ) : loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Verifying invitation...
          </div>
        ) : invitation ? (
          <div className="rounded-md border p-4 text-sm">
            <p>
              <strong>{invitation.fullName || invitation.email}</strong> is invited as{" "}
              <strong>{invitation.role}</strong> to{" "}
              <strong>{invitation.tenant.name}</strong>.
            </p>
            <p className="mt-1 text-muted-foreground">
              Signed in as {invitation.email}
            </p>
            {!invitation.emailVerified ? (
              <p className="mt-2 text-destructive">
                Verify your email before accepting this invitation.
              </p>
            ) : invitation.tenant.status !== "ACTIVE" ? (
              <p className="mt-2 text-amber-700">
                Tenant onboarding is not complete yet. Try again after the tenant is active.
              </p>
            ) : null}
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </CardContent>
      {isSignedIn && invitation ? (
        <CardFooter className="justify-end border-t pt-4">
          <Button
            onClick={() => void accept()}
            disabled={
              submitting ||
              !invitation.emailVerified ||
              invitation.tenant.status !== "ACTIVE"
            }
          >
            {submitting ? "Accepting..." : "Accept invitation"}
          </Button>
        </CardFooter>
      ) : null}
    </Card>
  );
}

export default function InvitationAcceptancePage() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl items-center px-4 py-10">
      <Suspense fallback={<div className="text-sm text-muted-foreground">Loading invitation...</div>}>
        <InvitationAcceptanceForm />
      </Suspense>
    </main>
  );
}
