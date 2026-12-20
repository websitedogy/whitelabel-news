"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { KeyRound, Loader2 } from "lucide-react";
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
import {
  validateEmail,
  validatePassword,
  validateVerificationCode,
} from "@/lib/auth-validation";

function ForgotPasswordForm() {
  const [step, setStep] = useState<"request" | "reset">("request");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSendResetCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
        "/v1/auth/password-reset/request",
        {
          method: "POST",
          body: JSON.stringify({ email: email.trim() }),
        },
      );
      setInfoMessage(result.message);
      setStep("reset");
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Unable to request a reset code.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const codeError = validateVerificationCode(code);
    if (codeError) {
      setFormError(codeError);
      return;
    }
    const passwordError = validatePassword(newPassword);
    if (passwordError) {
      setFormError(passwordError);
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch("/v1/auth/password-reset/confirm", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          code: code.trim(),
          password: newPassword,
        }),
      });
      window.location.assign("/login?password_reset=1");
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to reset password.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {step === "request" ? "Forgot password" : "Reset your password"}
        </CardTitle>
        <CardDescription>
          {step === "request"
            ? "Enter your account email and we will send a password reset code."
            : `Enter the 6-digit code sent to ${email} and choose a new password.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {infoMessage ? (
          <p className="mb-4 rounded-md border border-border bg-muted px-3 py-2 text-xs">
            {infoMessage}
          </p>
        ) : null}
        {step === "request" ? (
          <form onSubmit={handleSendResetCode} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="reset-email">Email</Label>
              <Input
                id="reset-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={submitting}
                required
              />
            </div>
            {formError ? (
              <p role="alert" className="text-xs text-destructive">
                {formError}
              </p>
            ) : null}
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Sending reset code...
                </>
              ) : (
                <>
                  <KeyRound className="size-4" />
                  Send reset code
                </>
              )}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="reset-email-confirm">Email</Label>
              <Input
                id="reset-email-confirm"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={submitting}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reset-code">Reset code</Label>
              <Input
                id="reset-code"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                disabled={submitting}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reset-password">New password</Label>
              <Input
                id="reset-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                disabled={submitting}
                required
              />
            </div>
            {formError ? (
              <p role="alert" className="text-xs text-destructive">
                {formError}
              </p>
            ) : null}
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Updating password..." : "Reset password"}
            </Button>
          </form>
        )}
      </CardContent>
      <CardFooter className="justify-center border-t border-border pt-4 text-sm">
        <Link href="/login" className="underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </CardFooter>
    </Card>
  );
}

export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <Suspense
        fallback={
          <div className="text-center text-sm text-muted-foreground">
            Loading...
          </div>
        }
      >
        <ForgotPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
