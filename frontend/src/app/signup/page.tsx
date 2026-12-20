"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, UserPlus } from "lucide-react";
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
import { validateEmail, validatePassword } from "@/lib/auth-validation";
import { sanitizeRedirectPath } from "@/lib/env";

function SignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = sanitizeRedirectPath(
    searchParams.get("redirect_url"),
    "/auth/redirect",
  );
  const { isLoaded, isSignedIn } = useAuth();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setEmail(searchParams.get("email") ?? "");
  }, [searchParams]);

  async function handleSignup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!firstName.trim()) {
      setFormError("First name is required.");
      return;
    }
    const emailError = validateEmail(email);
    if (emailError) {
      setFormError(emailError);
      return;
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      setFormError(passwordError);
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch("/v1/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          password,
          firstName: firstName.trim(),
          lastName: lastName.trim() || undefined,
        }),
      });
      const params = new URLSearchParams({
        email: email.trim(),
        redirect_url: redirectTo,
      });
      router.push(`/verify-email?${params.toString()}`);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to create account.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!isLoaded || isSignedIn) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{isSignedIn ? "Account active" : "Loading..."}</CardTitle>
          <CardDescription>
            {isSignedIn
              ? "You are already signed in."
              : "Checking your current session..."}
          </CardDescription>
        </CardHeader>
        {isSignedIn ? (
          <CardFooter className="justify-end">
            <Button onClick={() => router.push(redirectTo)}>
              Go to Workspace
            </Button>
          </CardFooter>
        ) : null}
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create an account</CardTitle>
        <CardDescription>
          Sign up with your email address and verify it to activate your
          account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSignup} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="signup-first-name">First name</Label>
              <Input
                id="signup-first-name"
                autoComplete="given-name"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                disabled={submitting}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="signup-last-name">Last name</Label>
              <Input
                id="signup-last-name"
                autoComplete="family-name"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                disabled={submitting}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="signup-email">Email</Label>
            <Input
              id="signup-email"
              type="email"
              autoComplete="email"
              placeholder="editor@newsroom.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={submitting}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="signup-password">Password</Label>
            <Input
              id="signup-password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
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
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Creating account...
              </>
            ) : (
              <>
                <UserPlus className="size-4" />
                Sign up
              </>
            )}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center border-t border-border pt-4 text-sm text-muted-foreground">
        <span>
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </span>
      </CardFooter>
    </Card>
  );
}

export default function SignupPage() {
  return (
    <AuthShell>
      <Suspense
        fallback={
          <div className="text-center text-sm text-muted-foreground">
            Loading...
          </div>
        }
      >
        <SignupForm />
      </Suspense>
    </AuthShell>
  );
}
