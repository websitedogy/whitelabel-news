"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2, MailCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/native-auth";
import { validateEmail, validateVerificationCode } from "@/lib/auth-validation";
import { sanitizeRedirectPath } from "@/lib/env";

interface VerificationResponse {
  accessToken: string;
  expiresIn: number;
  user: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    name: string | null;
    emailVerified: boolean;
    platformRole: "NONE" | "PLATFORM_SUPER_ADMIN";
  };
}

function VerifyEmailForm() {
  const searchParams = useSearchParams();
  const { setSession } = useAuth();
  const redirectTo = sanitizeRedirectPath(
    searchParams.get("redirect_url"),
    "/auth/redirect",
  );
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [code, setCode] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setInfoMessage(null);
    const emailError = validateEmail(email);
    if (emailError) {
      setFormError(emailError);
      return;
    }
    const codeError = validateVerificationCode(code);
    if (codeError) {
      setFormError(codeError);
      return;
    }

    setSubmitting(true);
    try {
      const session = await apiFetch<VerificationResponse>(
        "/v1/auth/verify-email",
        {
          method: "POST",
          body: JSON.stringify({ email: email.trim(), code: code.trim() }),
        },
      );
      setSession(session);
      window.location.assign(redirectTo);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to verify email.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setFormError(null);
    setInfoMessage(null);
    const emailError = validateEmail(email);
    if (emailError) {
      setFormError(emailError);
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiFetch<{ message: string }>(
        "/v1/auth/verification/resend",
        {
          method: "POST",
          body: JSON.stringify({ email: email.trim() }),
        },
      );
      setInfoMessage(result.message);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to resend the code.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Verify your email</CardTitle>
        <CardDescription>
          Enter the 6-digit code sent to your email address.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleVerify} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="verify-email-address">Email</Label>
            <Input
              id="verify-email-address"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={submitting}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="verify-code">Verification code</Label>
            <Input
              id="verify-code"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              disabled={submitting}
              required
            />
          </div>
          {formError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {formError}
            </p>
          ) : null}
          {infoMessage ? (
            <p className="rounded-md border border-border bg-muted px-3 py-2 text-xs">
              {infoMessage}
            </p>
          ) : null}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Verifying...
              </>
            ) : (
              <>
                <MailCheck className="size-4" />
                Verify email
              </>
            )}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="flex items-center justify-between border-t border-border pt-4 text-sm">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={submitting}
          onClick={() => void handleResend()}
        >
          Resend code
        </Button>
        <Link
          href="/signup"
          className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Back to sign up
        </Link>
      </CardFooter>
    </Card>
  );
}

export default function VerifyEmailPage() {
  return (
    <AuthShell>
      <Suspense
        fallback={
          <div className="text-center text-sm text-muted-foreground">
            Loading...
          </div>
        }
      >
        <VerifyEmailForm />
      </Suspense>
    </AuthShell>
  );
}
