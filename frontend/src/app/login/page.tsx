"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2, LogIn } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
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
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { validateEmail, validatePassword } from "@/lib/auth-validation";
import { sanitizeRedirectPath } from "@/lib/env";

interface LoginResponse {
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

function LoginForm() {
  const searchParams = useSearchParams();
  const redirectTo = sanitizeRedirectPath(
    searchParams.get("redirect_url"),
    "/auth/redirect",
  );
  const { isLoaded, isSignedIn, setSession } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [tenantBranding, setTenantBranding] = useState<{
    name: string;
    organizationName: string | null;
  } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const hostname = window.location.hostname.toLowerCase();
    const platformDomain = process.env.NEXT_PUBLIC_PLATFORM_DOMAIN
      ?.trim()
      .toLowerCase();
    if (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1" ||
      (platformDomain && hostname === platformDomain)
    ) {
      return;
    }
    let cancelled = false;
    void apiFetch<{
      tenant: { name: string; organizationName: string | null };
    }>("/v1/public/site")
      .then((res) => {
        if (!cancelled && res?.tenant?.name) {
          setTenantBranding(res.tenant);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      window.location.assign(redirectTo);
    }
  }, [isLoaded, isSignedIn, redirectTo]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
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
      const session = await apiFetch<LoginResponse>("/v1/auth/password-login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      setSession(session);
      window.location.assign(redirectTo);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to sign in.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!isLoaded || isSignedIn) {
    return (
      <Card className="border-blue-100 shadow-lg shadow-blue-950/5 dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle>Redirecting to Workspace</CardTitle>
          <CardDescription>
            {isSignedIn
              ? "Your session is active. Opening your dashboard..."
              : "Checking your current session..."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-blue-600" />
          <span>Please wait...</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-blue-100 shadow-lg shadow-blue-950/5 dark:border-slate-800 dark:bg-slate-900">
      <CardHeader className="space-y-1">
        <CardTitle className="text-xl font-semibold">
          {tenantBranding
            ? `Sign in to ${tenantBranding.name}`
            : "Sign in to your account"}
        </CardTitle>
        <CardDescription>
          {tenantBranding
            ? `Enter your ${tenantBranding.organizationName || tenantBranding.name} workspace credentials.`
            : "Enter your credentials to access your white-label news workspace."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="login-email">Email</Label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={submitting}
              required
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="login-password">Password</Label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-blue-600 underline-offset-4 hover:underline dark:text-blue-400"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="••••••••"
                className="pr-10"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={submitting}
                required
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
                disabled={submitting}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
              >
                {showPassword ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
          {formError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {formError}
            </p>
          ) : null}
          <Button
            type="submit"
            className="h-9 w-full bg-blue-600 text-white hover:bg-blue-700"
            disabled={submitting}
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Signing in...
              </>
            ) : (
              <>
                <LogIn className="size-4" />
                Sign in
              </>
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <AuthShell>
      <Suspense
        fallback={
          <div className="text-center text-sm text-muted-foreground">
            Loading...
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
