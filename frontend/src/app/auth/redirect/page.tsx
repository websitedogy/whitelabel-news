"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/native-auth";
import { Loader2, ShieldCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import type { SessionContextResponse } from "@/lib/auth-routing";

export default function AuthRedirectPage() {
  const router = useRouter();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded) {
      return;
    }

    if (!isSignedIn) {
      router.replace("/login");
      return;
    }

    let cancelled = false;

    async function resolveTarget() {
      try {
        let token = await getToken();
        if (!token) {
          await new Promise((r) => setTimeout(r, 250));
          token = await getToken();
        }
        if (!token) {
          setError(
            "Unable to obtain active session token. Please refresh or sign in again.",
          );
          return;
        }

        const ctx = await apiFetch<SessionContextResponse>(
          "/v1/auth/session-context",
          { token },
        );
        if (cancelled) {
          return;
        }
        window.location.assign(ctx.redirectTo);
      } catch (err) {
        if (cancelled) {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Unable to resolve your authorized dashboard.";
        setError(message);
      }
    }

    void resolveTarget();

    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded, isSignedIn, router]);

  return (
    <AuthShell>
      <Card className="border-blue-100 shadow-sm dark:border-slate-800">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex size-10 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
            <ShieldCheck className="size-5" />
          </div>
          <CardTitle>Verifying Workspace Access</CardTitle>
          <CardDescription>
            Confirming your identity, tenant memberships, and dashboard role.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-4 pb-6">
          {error ? (
            <div className="w-full space-y-3 text-center">
              <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </p>
              <div className="flex justify-center gap-2">
                <Button
                  variant="outline"
                  onClick={() => router.replace("/access-denied")}
                >
                  View Access Details
                </Button>
                <Button onClick={() => window.location.reload()}>Retry</Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-blue-600" />
              <span>Resolving authorized workspace...</span>
            </div>
          )}
        </CardContent>
      </Card>
    </AuthShell>
  );
}
