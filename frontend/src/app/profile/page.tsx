"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useAuth, useUser } from "@/lib/native-auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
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
import { apiFetch } from "@/lib/api-client";

interface BackendProfileResponse {
  user: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    name: string | null;
    emailVerified: boolean;
    lastSignInAt: string | null;
  };
  session: {
    id: string | null;
  };
}

interface AuthSession {
  id: string;
  status: string;
  expiresAt: string;
  lastUsedAt: string;
  userAgent: string | null;
}

export default function ProfilePage() {
  const queryClient = useQueryClient();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const { signOut } = useAuth();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFirstName(user.firstName ?? "");
      setLastName(user.lastName ?? "");
    }
  }, [user]);

  const profileQuery = useQuery({
    queryKey: ["auth", "me", user?.id],
    enabled: Boolean(isLoaded && isSignedIn),
    queryFn: async () => {
      const token = await getToken();
      return apiFetch<BackendProfileResponse>("/v1/auth/me", { token });
    },
  });

  const sessionsQuery = useQuery({
    queryKey: ["auth", "sessions", user?.id],
    enabled: Boolean(isLoaded && isSignedIn && user),
    queryFn: async () => {
      const token = await getToken();
      if (!token) {
        throw new Error("User session is not available.");
      }
      const result = await apiFetch<{ sessions: AuthSession[] }>(
        "/v1/auth/sessions",
        { token },
      );
      return result.sessions;
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: async () => {
      const token = await getToken();
      if (!token) {
        throw new Error("User session is not available.");
      }
      return apiFetch("/v1/auth/me", {
        method: "PATCH",
        token,
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
        }),
      });
    },
    onSuccess: async () => {
      setErrorMessage(null);
      setStatusMessage("Profile updated.");
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
    onError: (err) => {
      setStatusMessage(null);
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to update profile.",
      );
    },
  });

  const revokeSessionMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      const token = await getToken();
      if (!token) {
        throw new Error("User session is not available.");
      }
      await apiFetch(
        `/v1/auth/sessions/${encodeURIComponent(sessionId)}/revoke`,
        {
          method: "POST",
          token,
        },
      );
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] });
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof Error ? err.message : "Unable to revoke session.",
      );
    },
  });

  async function handleProfileSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);
    updateProfileMutation.mutate();
  }

  async function handleSignOut() {
    await signOut({ redirectUrl: "/login" });
  }

  if (!isLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isSignedIn || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Authentication required</CardTitle>
            <CardDescription>
              Sign in to view your profile and active sessions.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-end">
            <Link href="/login">
              <Button>Go to Sign in</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const primaryEmail =
    user.emailAddress ?? profileQuery.data?.user.email ?? "No email";
  const emailVerified =
    user.primaryEmailAddress?.verification?.status === "verified" ||
    Boolean(profileQuery.data?.user.emailVerified);

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b border-border bg-background px-4 py-3 sm:px-8">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <Link href="/" className="text-sm font-semibold tracking-tight">
            White-Label News
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button variant="outline" size="sm" onClick={handleSignOut}>
              <LogOut className="size-4" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>User Profile</CardTitle>
                <CardDescription>
                  Manage your account profile and active sessions.
                </CardDescription>
              </div>
              <Badge variant={emailVerified ? "default" : "secondary"}>
                <ShieldCheck className="mr-1 size-3.5" />
                {emailVerified ? "Verified Email" : "Unverified Email"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleProfileSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="profile-email">Primary Email</Label>
                <Input id="profile-email" value={primaryEmail} disabled />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="profile-first-name">First name</Label>
                  <Input
                    id="profile-first-name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    disabled={updateProfileMutation.isPending}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-last-name">Last name</Label>
                  <Input
                    id="profile-last-name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    disabled={updateProfileMutation.isPending}
                  />
                </div>
              </div>

              {errorMessage ? (
                <p
                  role="alert"
                  className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {errorMessage}
                </p>
              ) : null}

              {statusMessage ? (
                <p className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-foreground">
                  {statusMessage}
                </p>
              ) : null}

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-muted-foreground">
                  {profileQuery.isLoading
                    ? "Syncing with backend..."
                    : profileQuery.isError
                      ? "Backend sync unavailable"
                      : `Synced ID: ${profileQuery.data?.user.id ?? "pending"}`}
                </span>
                <Button
                  type="submit"
                  disabled={updateProfileMutation.isPending}
                >
                  {updateProfileMutation.isPending
                    ? "Saving..."
                    : "Save Profile"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Active Sessions</CardTitle>
            <CardDescription>
              Review and revoke active authentication sessions for your account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {sessionsQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">
                Loading sessions...
              </p>
            ) : sessionsQuery.data && sessionsQuery.data.length > 0 ? (
              sessionsQuery.data.map((sess) => {
                const isCurrent = sess.id === profileQuery.data?.session.id;
                return (
                  <div
                    key={sess.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <span>{sess.userAgent ?? "Web Session"}</span>
                        {isCurrent ? (
                          <Badge variant="outline">Current</Badge>
                        ) : null}
                        <Badge variant="secondary">{sess.status}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Last active:{" "}
                        {sess.lastUsedAt
                          ? new Date(sess.lastUsedAt).toLocaleString()
                          : "Recently"}
                      </p>
                    </div>
                    {!isCurrent ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={revokeSessionMutation.isPending}
                        onClick={() => revokeSessionMutation.mutate(sess.id)}
                      >
                        <Trash2 className="size-3.5" />
                        Revoke
                      </Button>
                    ) : null}
                  </div>
                );
              })
            ) : (
              <p className="text-sm text-muted-foreground">
                No additional sessions reported.
              </p>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
