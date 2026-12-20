"use client";

import Link from "next/link";
import {
  CheckCircle2,
  FilePlus2,
  FileText,
  FolderTree,
  Globe,
  Image as ImageIcon,
  Lock,
  PieChart,
  ShieldCheck,
} from "lucide-react";
import { useWorkspaceContext } from "@/components/dashboard/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { hasAnyPermission, hasPermission } from "@/lib/auth-routing";

export default function EditorDashboardPage() {
  const { session } = useWorkspaceContext();
  const perms = session.permissions;

  const canViewArticles = hasAnyPermission(perms, [
    "articles.view",
    "articles.review",
    "articles.approve",
    "articles.publish",
  ]);
  const canCreateArticle = hasPermission(perms, "articles.create");
  const canReviewOrApprove = hasAnyPermission(perms, [
    "articles.review",
    "articles.approve",
    "articles.reject",
  ]);
  const canPublish = hasAnyPermission(perms, [
    "articles.publish",
    "articles.schedule",
    "articles.unpublish",
  ]);
  const canManageCategories = hasAnyPermission(perms, [
    "categories.view",
    "categories.create",
    "categories.edit",
    "categories.delete",
  ]);
  const canAccessMedia = hasAnyPermission(perms, [
    "media.view",
    "media.upload",
    "media.edit",
    "media.delete",
  ]);
  const canViewSeo = hasAnyPermission(perms, ["seo.view", "seo.edit"]);
  const canViewReports = hasAnyPermission(perms, [
    "reports.view",
    "reports.export",
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {session.activeTenant?.tenantName} — Editor Dashboard
          </h1>
          <p className="text-sm text-muted-foreground">
            Your modules and actions adapt dynamically to the {perms.length} permissions assigned by your Tenant Admin.
          </p>
        </div>
        {canCreateArticle ? (
          <Link href="/editor/articles/create">
            <Button className="bg-blue-600 text-white hover:bg-blue-700">
              <FilePlus2 className="mr-1.5 size-4" />
              Create Article
            </Button>
          </Link>
        ) : null}
      </div>

      {perms.length === 0 ? (
        <Card className="border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="size-4 text-amber-600" />
              No Editorial Permissions Assigned Yet
            </CardTitle>
            <CardDescription>
              Ask your Tenant Admin to assign article, review, media, or category permissions to your account.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {canViewArticles || canCreateArticle ? (
          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="size-4 text-blue-600" />
                Articles Workspace
              </CardTitle>
              <CardDescription>
                {canReviewOrApprove && canPublish
                  ? "Authoring, editorial review, approval, and publishing enabled."
                  : canReviewOrApprove
                    ? "Draft review and editorial approval enabled."
                    : "Article authoring and reading enabled."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2">
              {canViewArticles ? (
                <Link href="/editor/articles">
                  <Button size="sm" variant="outline">
                    Open Articles
                  </Button>
                </Link>
              ) : null}
              {canCreateArticle ? (
                <Link href="/editor/articles/create">
                  <Button size="sm" className="bg-blue-600 text-white hover:bg-blue-700">
                    New Draft
                  </Button>
                </Link>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {canAccessMedia ? (
          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ImageIcon className="size-4 text-blue-600" />
                Media Library
              </CardTitle>
              <CardDescription>
                Tenant-scoped image and asset access.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/editor/media">
                <Button size="sm" variant="outline">
                  Open Media Library
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : null}

        {canManageCategories ? (
          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FolderTree className="size-4 text-blue-600" />
                Categories Access
              </CardTitle>
              <CardDescription>
                Permitted category management capabilities enabled.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Assigned:{" "}
              {perms
                .filter((p) => p.startsWith("categories."))
                .join(", ")}
            </CardContent>
          </Card>
        ) : null}

        {canViewSeo ? (
          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Globe className="size-4 text-blue-600" />
                SEO Controls
              </CardTitle>
              <CardDescription>
                Tenant SEO configuration permissions active.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Assigned: {perms.filter((p) => p.startsWith("seo.")).join(", ")}
            </CardContent>
          </Card>
        ) : null}

        {canViewReports ? (
          <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <PieChart className="size-4 text-blue-600" />
                Editorial Reports
              </CardTitle>
              <CardDescription>
                Tenant reporting & export permissions enabled.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Assigned: {perms.filter((p) => p.startsWith("reports.")).join(", ")}
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Card className="border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-blue-600" />
            Effective Assigned Permissions ({perms.length})
          </CardTitle>
          <CardDescription>
            Authoritative permission list enforced by the backend guard on every request.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {perms.map((perm) => (
              <Badge
                key={perm}
                variant="outline"
                className="gap-1 font-mono text-xs"
              >
                <CheckCircle2 className="size-3 text-emerald-600" />
                {perm}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
