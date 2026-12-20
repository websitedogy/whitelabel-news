"use client";

import { useRouter } from "next/navigation";
import { useAuth, useUser } from "@/lib/native-auth";
import { LogOut, RefreshCw, ShieldAlert } from "lucide-react";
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

export default function AccessDeniedPage() {
  const router = useRouter();
  const { user } = useUser();
  const { signOut } = useAuth();

  async function handleSignOut() {
    await signOut({ redirectUrl: "/login" });
  }

  return (
    <AuthShell>
      <Card className="border-blue-100 shadow-sm dark:border-slate-800">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex size-11 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
            <ShieldAlert className="size-5" />
          </div>
          <CardTitle>Workspace Access Not Provisioned</CardTitle>
          <CardDescription>
            No active Platform Super Admin, Tenant Admin, or Editor membership
            is currently active for{" "}
            <strong>
              {user?.primaryEmailAddress?.emailAddress ?? "your account"}
            </strong>
            .
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-center text-sm text-muted-foreground">
          <p>
            If your Tenant Admin or Super Admin recently invited or reactivated
            your account, verify your invitation email and retry access
            resolution.
          </p>
          <p className="text-xs">
            If your account or tenant membership was suspended or revoked,
            please contact your administrator.
          </p>
        </CardContent>
        <CardFooter className="flex flex-wrap justify-center gap-2 border-t border-border pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.replace("/auth/redirect")}
          >
            <RefreshCw className="mr-1.5 size-4" />
            Re-check Access
          </Button>
          <Button
            type="button"
            className="bg-blue-600 text-white hover:bg-blue-700"
            onClick={() => void handleSignOut()}
          >
            <LogOut className="mr-1.5 size-4" />
            Sign Out
          </Button>
        </CardFooter>
      </Card>
    </AuthShell>
  );
}
