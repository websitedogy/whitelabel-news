"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  ArrowUp,
  ArrowDown,
  Download,
  ExternalLink,
  Eye,
  LayoutTemplate,
  LoaderCircle,
  Save,
  Upload,
} from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { useWorkspaceContext } from "@/components/dashboard/workspace-context";
import { apiFetch } from "@/lib/api-client";
import { DemoNewsHomepage } from "@/components/public-site/demo-news-homepage";
import type { PublicArticleItem, PublicTenantInfo } from "@/lib/public-site";
import type { PublicNavigationItem } from "@/components/public-site/public-site-header";
import {
  HOMEPAGE_LOCALES,
  HOMEPAGE_THEMES,
  HOMEPAGE_WIDGETS,
  type HomepageLocale,
  type HomepageLayoutConfig,
  type HomepageThemeId,
  type HomepageWidgetConfig,
  type HomepageWidgetType,
} from "@/lib/homepage-layout";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatPostType } from "@/lib/public-site-copy";

const HOMEPAGE_BACKUP_FORMAT = "white-label-news-homepage-layout";

interface HomepageLayoutBackup {
  format: typeof HOMEPAGE_BACKUP_FORMAT;
  version: 1;
  tenantId: string;
  tenantName: string;
  exportedAt: string;
  layout: {
    themeId: HomepageThemeId;
    locale: HomepageLocale;
    widgets: HomepageWidgetConfig[];
    breakingStories: string[];
  };
}

interface HomepagePreviewArticle extends Omit<PublicArticleItem, "authorName"> {
  status: string;
  author?: { name: string | null } | null;
}

interface HomepagePreviewData {
  tenant: PublicTenantInfo;
  articles: PublicArticleItem[];
  navigationItems: PublicNavigationItem[];
  domain: string;
}

interface HomepagePreviewSettings {
  name: string;
  organizationName: string | null;
  logoUrl: string | null;
  primaryDomain: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseBreakingStoriesText(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((story) => story.trim())
    .filter(Boolean);
}

function parseHomepageLayoutBackup(
  value: unknown,
  expectedTenantId: string,
): HomepageLayoutConfig {
  if (
    !isRecord(value) ||
    value.format !== HOMEPAGE_BACKUP_FORMAT ||
    value.version !== 1 ||
    value.tenantId !== expectedTenantId
  ) {
    throw new Error(
      "This is not a valid homepage backup for the selected tenant.",
    );
  }

  const rawLayout = value.layout;
  if (!isRecord(rawLayout)) {
    throw new Error("The backup does not contain a homepage layout.");
  }
  const theme = HOMEPAGE_THEMES.find(
    (item) => item.id === rawLayout.themeId,
  );
  const locale = HOMEPAGE_LOCALES.find(
    (item) => item.id === rawLayout.locale,
  );
  const rawWidgets = rawLayout.widgets;
  const rawBreakingStories = rawLayout.breakingStories ?? [];
  if (!theme || !locale || !Array.isArray(rawWidgets)) {
    throw new Error(
      "The backup contains an invalid theme, language, or section list.",
    );
  }

  const widgets: HomepageWidgetConfig[] = rawWidgets.map((widget) => {
    if (!isRecord(widget) || typeof widget.type !== "string") {
      throw new Error("The backup contains an invalid homepage section.");
    }
    const definition = HOMEPAGE_WIDGETS.find(
      (item) => item.type === widget.type,
    );
    if (!definition || typeof widget.enabled !== "boolean") {
      throw new Error("The backup contains an invalid homepage section.");
    }
    return { type: definition.type, enabled: widget.enabled };
  });
  const widgetTypes = new Set(widgets.map((widget) => widget.type));
  if (
    widgets.length !== HOMEPAGE_WIDGETS.length ||
    widgetTypes.size !== HOMEPAGE_WIDGETS.length
  ) {
    throw new Error(
      "The backup must contain each homepage section exactly once.",
    );
  }

  if (
    !Array.isArray(rawBreakingStories) ||
    rawBreakingStories.length > 10 ||
    !rawBreakingStories.every(
      (story) =>
        typeof story === "string" &&
        story.trim().length > 0 &&
        story.trim().length <= 240,
    )
  ) {
    throw new Error("The backup contains invalid breaking-news headlines.");
  }

  return {
    themeId: theme.id,
    locale: locale.id,
    widgets,
    breakingStories: rawBreakingStories.map((story) => story.trim()),
  };
}

function buildPreviewNavigation(
  articles: PublicArticleItem[],
  locale: HomepageLocale,
): PublicNavigationItem[] {
  const categories = new Map<string, string>();
  for (const article of articles) {
    for (const category of article.categories) {
      categories.set(category.slug, category.name);
    }
  }
  if (categories.size) {
    return Array.from(categories.entries())
      .sort((left, right) => left[1].localeCompare(right[1]))
      .slice(0, 6)
      .map(([slug, name]) => ({
        label: name,
        href: `/?category=${encodeURIComponent(slug)}#latest`,
      }));
  }
  return Array.from(new Set(articles.map((article) => article.postType)))
    .slice(0, 4)
    .map((type) => ({
      label: formatPostType(type, locale),
      href: `/?type=${encodeURIComponent(type)}#latest`,
    }));
}

export default function TenantHomepageLayoutPage() {
  const { getToken } = useAuth();
  const { session } = useWorkspaceContext();
  const [layout, setLayout] = useState<HomepageLayoutConfig | null>(null);
  const [savedLayout, setSavedLayout] =
    useState<HomepageLayoutConfig | null>(null);
  const [breakingStoriesText, setBreakingStoriesText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"designer" | "backups">("designer");
  const [previewMode, setPreviewMode] = useState(false);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<HomepagePreviewData | null>(
    null,
  );
  const [previewLoading, setPreviewLoading] = useState(false);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const activeTenant = session.activeTenant;

  useEffect(() => {
    const domain = activeTenant?.primaryDomain;
    if (!domain) {
      setPreviewUrl(null);
      return;
    }

    try {
      const previewOrigin = new URL(`${window.location.protocol}//${domain}`);
      const isLocalTenantDomain =
        domain === "localhost" ||
        domain === "127.0.0.1" ||
        domain.endsWith(".localtest.me") ||
        domain.endsWith(".localhost");
      if (isLocalTenantDomain && window.location.port) {
        previewOrigin.port = window.location.port;
      }
      setPreviewUrl(`${previewOrigin.origin}/`);
    } catch {
      setPreviewUrl(null);
      setError("The active tenant domain is not a valid preview address.");
    }
  }, [activeTenant?.primaryDomain]);

  useEffect(() => {
    setPreviewData(null);
    setPreviewMode(false);
  }, [activeTenant?.tenantId]);

  useEffect(() => {
    let cancelled = false;
    async function loadLayout() {
      try {
        const token = await getToken();
        const result = await apiFetch<HomepageLayoutConfig>(
          "/v1/admin/homepage-layout",
          { token },
        );
        if (!cancelled) {
          setLayout(result);
          setSavedLayout(result);
          setBreakingStoriesText(result.breakingStories.join("\n"));
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load homepage layout.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadLayout();
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  function setWidgetEnabled(type: HomepageWidgetType, enabled: boolean) {
    setLayout((current) =>
      current
        ? {
            ...current,
            widgets: current.widgets.map((widget) =>
              widget.type === type ? { ...widget, enabled } : widget,
            ),
          }
        : current,
    );
    setSuccess(null);
  }

  function moveWidget(index: number, offset: -1 | 1) {
    setLayout((current) => {
      if (!current) return current;
      const target = index + offset;
      if (target < 0 || target >= current.widgets.length) return current;
      const widgets = [...current.widgets];
      [widgets[index], widgets[target]] = [widgets[target], widgets[index]];
      return { ...current, widgets };
    });
    setSuccess(null);
  }

  async function saveLayout() {
    if (!layout) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      const updated = await apiFetch<HomepageLayoutConfig>(
        "/v1/admin/homepage-layout",
        {
          method: "PUT",
          token,
          body: JSON.stringify({
            themeId: layout.themeId,
            locale: layout.locale,
            widgets: layout.widgets,
            breakingStories: parseBreakingStoriesText(breakingStoriesText),
          }),
        },
      );
      setLayout(updated);
      setSavedLayout(updated);
      setBreakingStoriesText(updated.breakingStories.join("\n"));
      setPreviewRevision((revision) => revision + 1);
      setSuccess("Homepage layout published to your tenant website.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not save homepage design.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function togglePreviewMode() {
    if (previewMode) {
      setPreviewMode(false);
      return;
    }
    if (!layout) return;

    setPreviewLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const [settings, articleRows] = await Promise.all([
        apiFetch<HomepagePreviewSettings>("/v1/admin/settings", { token }),
        apiFetch<HomepagePreviewArticle[]>("/v1/admin/articles", { token }),
      ]);
      const articles = articleRows
        .filter((article) => article.status === "PUBLISHED")
        .map(
          (article): PublicArticleItem => ({
            ...article,
            tags: article.tags ?? [],
            categories: article.categories ?? [],
            authorName: article.author?.name ?? null,
          }),
        );
      setPreviewData({
        tenant: {
          name: settings.name,
          organizationName: settings.organizationName,
          logoUrl: settings.logoUrl,
          themeId: layout.themeId,
          locale: layout.locale,
        },
        articles,
        navigationItems: buildPreviewNavigation(articles, layout.locale),
        domain: settings.primaryDomain ?? activeTenant?.primaryDomain ?? "",
      });
      setPreviewRevision((revision) => revision + 1);
      setPreviewMode(true);
    } catch (previewError) {
      setError(
        previewError instanceof Error
          ? previewError.message
          : "Could not load homepage preview.",
      );
    } finally {
      setPreviewLoading(false);
    }
  }

  const hasVisibleStories =
    layout?.widgets.some(
      (widget) => widget.enabled && widget.type !== "newsroom-note",
    ) ?? false;
  const hasUnsavedChanges = Boolean(
    layout &&
      savedLayout &&
      JSON.stringify({
        themeId: layout.themeId,
        locale: layout.locale,
        widgets: layout.widgets,
        breakingStories: parseBreakingStoriesText(breakingStoriesText),
      }) !==
        JSON.stringify({
          themeId: savedLayout.themeId,
          locale: savedLayout.locale,
          widgets: savedLayout.widgets,
          breakingStories: savedLayout.breakingStories,
        }),
  );
  const breakingStoryCount = parseBreakingStoriesText(breakingStoriesText).length;
  const breakingStoriesValid =
    breakingStoryCount <= 10 &&
    parseBreakingStoriesText(breakingStoriesText).every(
      (story) => story.length <= 240,
    );

  function downloadBackup() {
    if (!layout || !activeTenant) return;
    const backup: HomepageLayoutBackup = {
      format: HOMEPAGE_BACKUP_FORMAT,
      version: 1,
      tenantId: activeTenant.tenantId,
      tenantName: activeTenant.tenantName,
      exportedAt: new Date().toISOString(),
      layout: {
        themeId: layout.themeId,
        locale: layout.locale,
        widgets: layout.widgets,
        breakingStories: parseBreakingStoriesText(breakingStoriesText),
      },
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: "application/json",
    });
    const downloadUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = downloadUrl;
    anchor.download = `${activeTenant.tenantSlug}-homepage-backup.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    setSuccess("Homepage layout backup downloaded.");
    setError(null);
  }

  async function uploadBackup(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setError(null);
    setSuccess(null);
    try {
      if (file.size > 1024 * 1024) {
        throw new Error("Homepage backup file must be smaller than 1 MB.");
      }
      const tenantId = activeTenant?.tenantId;
      if (!tenantId) {
        throw new Error("No active tenant is selected.");
      }
      const backup: unknown = JSON.parse(await file.text());
      const restoredLayout = parseHomepageLayoutBackup(backup, tenantId);
      setLayout(restoredLayout);
      setBreakingStoriesText(restoredLayout.breakingStories.join("\n"));
      setSuccess(
        "Backup loaded into the designer. Publish changes to apply it to your website.",
      );
      setActiveTab("designer");
    } catch (backupError) {
      setError(
        backupError instanceof Error
          ? backupError.message
          : "Could not read the homepage backup.",
      );
    } finally {
      input.value = "";
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-blue-700 dark:text-blue-300">
            <LayoutTemplate className="size-4" />
            Public website
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Homepage Page Designer
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Design, preview, back up, and publish the homepage shown to your
            readers.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {!layout
              ? "Loading saved design..."
              : hasUnsavedChanges
                ? "You have unpublished changes."
                : "Your current design is published."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void togglePreviewMode()}
            disabled={!layout || previewLoading}
          >
            {previewLoading ? (
              <LoaderCircle className="mr-2 size-4 animate-spin" />
            ) : (
              <Eye className="mr-2 size-4" />
            )}
            Preview mode {previewMode ? "on" : "off"}
          </Button>
          {previewUrl ? (
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium transition-colors hover:bg-muted"
            >
              <ExternalLink className="size-4" />
              Open website
            </a>
          ) : null}
          <Button
            onClick={() => void saveLayout()}
            disabled={
              !layout ||
              loading ||
              saving ||
              !breakingStoriesValid ||
              !hasVisibleStories ||
              !hasUnsavedChanges
            }
          >
            {saving ? (
              <LoaderCircle className="mr-2 size-4 animate-spin" />
            ) : (
              <Save className="mr-2 size-4" />
            )}
            {saving ? "Publishing..." : "Publish changes"}
          </Button>
        </div>
      </div>
      {!previewUrl ? (
        <p className="text-sm text-amber-700 dark:text-amber-300">
          Add a primary tenant domain to enable website preview.
        </p>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </div>
      ) : null}
      {success ? (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          {success}
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 rounded-xl border bg-white p-8 text-sm text-muted-foreground dark:bg-slate-900">
          <LoaderCircle className="size-4 animate-spin" />
          Loading homepage configuration...
        </div>
      ) : layout ? (
        <>
          <div
            role="tablist"
            aria-label="Homepage designer views"
            className="flex gap-1 border-b"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "designer"}
              aria-controls="homepage-designer-panel"
              onClick={() => setActiveTab("designer")}
              className={`border-b-2 px-4 py-2.5 text-sm font-medium ${
                activeTab === "designer"
                  ? "border-blue-600 text-blue-700 dark:text-blue-300"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Designer
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "backups"}
              aria-controls="homepage-backups-panel"
              onClick={() => setActiveTab("backups")}
              className={`border-b-2 px-4 py-2.5 text-sm font-medium ${
                activeTab === "backups"
                  ? "border-blue-600 text-blue-700 dark:text-blue-300"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Layout Backups
            </button>
          </div>

          {activeTab === "designer" ? (
            <div id="homepage-designer-panel" role="tabpanel" className="space-y-6">
              {previewMode ? (
                <Card>
                  <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">
                        Draft homepage preview
                      </CardTitle>
                      <CardDescription>
                        Preview reflects your current draft, including
                        unpublished changes.
                      </CardDescription>
                    </div>
                    {previewUrl ? (
                      <a
                        href={previewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted"
                      >
                        <ExternalLink className="size-4" />
                        Open published website
                      </a>
                    ) : null}
                  </CardHeader>
                  <CardContent>
                    {previewData && layout ? (
                      <div
                        key={previewRevision}
                        className="max-h-[720px] overflow-auto rounded-lg border bg-white"
                      >
                        <DemoNewsHomepage
                          tenant={{
                            ...previewData.tenant,
                            themeId: layout.themeId,
                            locale: layout.locale,
                          }}
                          articles={previewData.articles}
                          navigationItems={previewData.navigationItems}
                          siteDomain={previewData.domain}
                          homepageLayout={{
                            ...layout,
                            breakingStories:
                              parseBreakingStoriesText(breakingStoriesText),
                          }}
                        />
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              ) : null}

              <Card>
            <CardHeader>
              <CardTitle className="text-base">Choose a visual theme</CardTitle>
              <CardDescription>
                Your portal name and logo stay the same; the selected theme
                changes the website’s accent colors and visual treatment.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-3">
              {HOMEPAGE_THEMES.map((theme) => {
                const selected = layout.themeId === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setLayout((current) =>
                        current ? { ...current, themeId: theme.id } : current,
                      );
                      setSuccess(null);
                    }}
                    className={`rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      selected
                        ? "border-blue-600 bg-blue-50/60 ring-1 ring-blue-600 dark:bg-blue-950/30"
                        : "border-border hover:bg-muted/50"
                    }`}
                  >
                    <span className="mb-3 flex items-center gap-2">
                      <span
                        className="size-4 rounded-full ring-2 ring-white ring-offset-2"
                        style={{ backgroundColor: theme.swatch }}
                      />
                      <span className="font-semibold">{theme.name}</span>
                      {selected ? (
                        <span className="ml-auto text-xs font-semibold text-blue-700 dark:text-blue-300">
                          Selected
                        </span>
                      ) : null}
                    </span>
                    <span className="block text-sm leading-5 text-muted-foreground">
                      {theme.description}
                    </span>
                  </button>
                );
              })}
            </CardContent>
              </Card>

              <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Public website language
              </CardTitle>
              <CardDescription>
                This changes portal navigation, labels, and dates. Article
                content remains in the language its editor writes.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <label className="grid max-w-sm gap-2 text-sm font-medium">
                Language
                <select
                  value={layout.locale}
                  onChange={(event) => {
                    const selected = HOMEPAGE_LOCALES.find(
                      (locale) => locale.id === event.target.value,
                    );
                    if (selected) {
                      setLayout((current) =>
                        current ? { ...current, locale: selected.id } : current,
                      );
                      setSuccess(null);
                    }
                  }}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  {HOMEPAGE_LOCALES.map((locale) => (
                    <option key={locale.id} value={locale.id}>
                      {locale.name}
                    </option>
                  ))}
                </select>
              </label>
            </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Breaking news ticker
                  </CardTitle>
                  <CardDescription>
                    Add up to 10 headlines, one per line. Leave empty to show
                    the latest published stories automatically.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  <label
                    htmlFor="breaking-news-headlines"
                    className="text-sm font-medium"
                  >
                    Headlines
                  </label>
                  <textarea
                    id="breaking-news-headlines"
                    value={breakingStoriesText}
                    onChange={(event) => {
                      setBreakingStoriesText(event.target.value);
                      setSuccess(null);
                    }}
                    rows={5}
                    maxLength={2410}
                    placeholder={"Breaking headline one\nBreaking headline two"}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                  <p className="text-xs text-muted-foreground">
                    {breakingStoryCount}/10 headlines · 240 characters each
                  </p>
                  {!breakingStoriesValid ? (
                    <p role="alert" className="text-sm text-destructive">
                      Use at most 10 headlines, each no longer than 240
                      characters.
                    </p>
                  ) : null}
                </CardContent>
              </Card>

              <Card>
            <CardHeader>
              <CardTitle className="text-base">Homepage sections</CardTitle>
              <CardDescription>
                Turn sections on or off and change their order. Move controls
                determine the top-to-bottom order on your public homepage.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {layout.widgets.map((widget, index) => {
                const definition = HOMEPAGE_WIDGETS.find(
                  (item) => item.type === widget.type,
                );
                if (!definition) return null;

                return (
                  <div
                    key={widget.type}
                    className={`flex items-center gap-3 rounded-xl border p-4 transition-colors ${
                      widget.enabled
                        ? "border-blue-200 bg-blue-50/40 dark:border-blue-900 dark:bg-blue-950/20"
                        : "border-border bg-muted/20"
                    }`}
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={widget.enabled}
                        onChange={(event) =>
                          setWidgetEnabled(widget.type, event.target.checked)
                        }
                        aria-label={`Show ${definition.name}`}
                        className="mt-1 size-4 shrink-0 accent-blue-700"
                      />
                      <span className="min-w-0">
                        <span className="block font-semibold">
                          {definition.name}
                        </span>
                        <span className="mt-1 block text-sm text-muted-foreground">
                          {definition.description}
                        </span>
                      </span>
                    </label>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Move ${definition.name} up`}
                        disabled={index === 0}
                        onClick={() => moveWidget(index, -1)}
                      >
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Move ${definition.name} down`}
                        disabled={index === layout.widgets.length - 1}
                        onClick={() => moveWidget(index, 1)}
                      >
                        <ArrowDown className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
              {!hasVisibleStories ? (
                <p className="text-sm text-destructive">
                  Keep at least one story section enabled to publish a usable
                  homepage.
                </p>
              ) : null}
            </CardContent>
              </Card>
            </div>
          ) : (
            <div id="homepage-backups-panel" role="tabpanel">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Layout Backups</CardTitle>
                  <CardDescription>
                    Download a tenant-scoped JSON backup or restore one into
                    the designer. Restoring changes only the draft; publish it
                    when you are ready to apply it to the website.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-5 md:grid-cols-2">
                  <section className="space-y-3 rounded-xl border p-4">
                    <div>
                      <h2 className="font-semibold">Download offline backup</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Save the current draft’s theme, language, section order,
                        and visibility as a JSON file.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={downloadBackup}
                      disabled={!layout}
                    >
                      <Download className="mr-2 size-4" />
                      Download backup
                    </Button>
                  </section>

                  <section className="space-y-3 rounded-xl border p-4">
                    <div>
                      <h2 className="font-semibold">Upload offline backup</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Restore a backup created for this tenant. You can review
                        it in Designer before publishing.
                      </p>
                    </div>
                    <input
                      ref={backupInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="sr-only"
                      onChange={(event) => void uploadBackup(event)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => backupInputRef.current?.click()}
                    >
                      <Upload className="mr-2 size-4" />
                      Choose backup file
                    </Button>
                  </section>

                  <p className="text-xs text-muted-foreground md:col-span-2">
                    Backups from another tenant or an unsupported version are
                    rejected. Uploading never publishes automatically.
                  </p>
                </CardContent>
              </Card>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
