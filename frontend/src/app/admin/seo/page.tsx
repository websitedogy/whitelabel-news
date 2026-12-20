import { Globe } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function TenantAdminSeoPage() {
  return (
    <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Globe className="size-4 text-blue-600" />
          SEO Governance Foundation
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Tenant SEO access is controlled via <code>seo.view</code> and{" "}
        <code>seo.edit</code> permissions stored in PostgreSQL and cached per membership.
      </CardContent>
    </Card>
  );
}
