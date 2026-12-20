"use client";

import { Lock } from "lucide-react";
import { MediaLibrary } from "@/components/admin/media-library";
import { useWorkspaceContext } from "@/components/dashboard/workspace-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { hasAnyPermission } from "@/lib/auth-routing";

export default function EditorMediaPage() {
  const { session } = useWorkspaceContext();
  const canView = hasAnyPermission(session.permissions, [
    "media.view",
    "media.upload",
  ]);
  if (!canView) {
    return (
      <Card className="border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="size-4 text-amber-600" />
            Permission Required: media.view
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Ask your Tenant Admin to grant access to the tenant media library.
        </CardContent>
      </Card>
    );
  }

  return (
    <MediaLibrary
      endpoint="/v1/editor/media"
      canUpload={session.permissions.includes("media.upload")}
      canEdit={session.permissions.includes("media.edit")}
      canDelete={session.permissions.includes("media.delete")}
    />
  );
}
