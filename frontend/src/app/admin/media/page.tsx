import { Image as ImageIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function TenantAdminMediaPage() {
  return (
    <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ImageIcon className="size-4 text-blue-600" />
          Media Library Foundation
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Tenant media isolation uses R2 prefix enforcement and{" "}
        <code>media.view</code>, <code>media.upload</code>, <code>media.edit</code>,{" "}
        <code>media.delete</code> permissions managed under Editors & Roles.
      </CardContent>
    </Card>
  );
}
