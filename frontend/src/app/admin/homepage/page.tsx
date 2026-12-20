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
  Plus,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { useWorkspaceContext } from "@/components/dashboard/workspace-context";
import { apiFetch } from "@/lib/api-client";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import { DemoNewsHomepage } from "@/components/public-site/demo-news-homepage";
import type { PublicArticleItem, PublicTenantInfo } from "@/lib/public-site";
import type { PublicNavigationItem } from "@/components/public-site/public-site-header";
import {
  HOMEPAGE_LOCALES,
  HOMEPAGE_THEMES,
  HOMEPAGE_WIDGETS,
  PAGE_BUILDER_WIDGET_TYPES,
  type HomepageLocale,
  type HomepageLayoutConfig,
  type HomepageThemeId,
  type HomepageWidgetConfig,
  type HomepageWidgetType,
  type PageBuilderCanvasConfig,
  type PageBuilderColumnConfig,
  type PageBuilderRowConfig,
  type PageBuilderWidgetConfig,
  type PageBuilderWidgetType,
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
    canvas: PageBuilderCanvasConfig | null;
    publishedCanvas: PageBuilderCanvasConfig | null;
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

interface ArticleCategoryOption {
  id: string;
  name: string;
  parentName: string | null;
}

interface HomepagePublishRevision {
  id: string;
  themeId: HomepageThemeId;
  locale: HomepageLocale;
  widgets: HomepageWidgetConfig[];
  breakingStories: string[];
  publishedCanvasLayout: PageBuilderCanvasConfig;
  publishedAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createBuilderId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}

function createEmptyCanvas(): PageBuilderCanvasConfig {
  return {
    rows: [
      {
        id: createBuilderId("row"),
        columns: [
          {
            id: createBuilderId("column"),
            width: 100,
            widgets: [],
          },
        ],
        gap: 16,
        background: null,
      },
    ],
    customCss: "",
  };
}

function parsePageBuilderCanvas(value: unknown): PageBuilderCanvasConfig | null {
  if (!isRecord(value) || !Array.isArray(value.rows)) return null;
  const rows: PageBuilderRowConfig[] = [];
  for (const rawRow of value.rows) {
    if (!isRecord(rawRow) || !Array.isArray(rawRow.columns)) return null;
    const columns: PageBuilderColumnConfig[] = [];
    for (const rawColumn of rawRow.columns) {
      if (!isRecord(rawColumn) || !Array.isArray(rawColumn.widgets)) return null;
      const widgets: PageBuilderWidgetConfig[] = [];
      for (const rawWidget of rawColumn.widgets) {
        if (
          !isRecord(rawWidget) ||
          typeof rawWidget.id !== "string" ||
          typeof rawWidget.type !== "string" ||
          !PAGE_BUILDER_WIDGET_TYPES.includes(
            rawWidget.type as PageBuilderWidgetType,
          ) ||
          !isRecord(rawWidget.settings)
        ) {
          return null;
        }
        widgets.push({
          id: rawWidget.id,
          type: rawWidget.type as PageBuilderWidgetType,
          settings: rawWidget.settings,
        });
      }
      columns.push({
        id: typeof rawColumn.id === "string"
          ? rawColumn.id
          : createBuilderId("column"),
        width: typeof rawColumn.width === "number" ? rawColumn.width : 100,
        widgets,
      });
    }
    rows.push({
      id: typeof rawRow.id === "string"
        ? rawRow.id
        : createBuilderId("row"),
      columns,
      gap: typeof rawRow.gap === "number" ? rawRow.gap : 16,
      background:
        typeof rawRow.background === "string" ? rawRow.background : null,
    });
  }
  return {
    rows,
    customCss:
      typeof value.customCss === "string" ? value.customCss.slice(0, 10000) : "",
  };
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
    canvas: parsePageBuilderCanvas(rawLayout.canvas) ?? createEmptyCanvas(),
    publishedCanvas:
      parsePageBuilderCanvas(rawLayout.publishedCanvas) ??
      parsePageBuilderCanvas(rawLayout.canvas) ??
      createEmptyCanvas(),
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
  const [publishRevisions, setPublishRevisions] = useState<
    HomepagePublishRevision[]
  >([]);
  const [categoryOptions, setCategoryOptions] = useState<
    ArticleCategoryOption[]
  >([]);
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
        const [result, categories] = await Promise.all([
          apiFetch<HomepageLayoutConfig>(
            "/v1/admin/homepage-layout",
            { token },
          ),
          apiFetch<ArticleCategoryOption[]>(
            "/v1/admin/categories",
            { token },
          ).catch(() => []),
        ]);
        if (!cancelled) {
          const normalized = {
            ...result,
            canvas:
              parsePageBuilderCanvas(result.canvas) ?? createEmptyCanvas(),
            publishedCanvas:
              parsePageBuilderCanvas(result.publishedCanvas) ??
              parsePageBuilderCanvas(result.canvas) ??
              createEmptyCanvas(),
          };
          setLayout(normalized);
          setSavedLayout(normalized);
          setCategoryOptions(categories);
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

  useEffect(() => {
    let cancelled = false;
    async function loadRevisions() {
      try {
        const token = await getToken();
        const revisions = await apiFetch<HomepagePublishRevision[]>(
          "/v1/admin/homepage-layout/revisions",
          { token },
        );
        if (!cancelled) setPublishRevisions(revisions);
      } catch {
        if (!cancelled) setPublishRevisions([]);
      }
    }
    void loadRevisions();
    return () => {
      cancelled = true;
    };
  }, [getToken, activeTenant?.tenantId]);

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

  function updateCanvas(
    updater: (canvas: PageBuilderCanvasConfig) => PageBuilderCanvasConfig,
  ) {
    setLayout((current) =>
      current
        ? {
            ...current,
            canvas: updater(current.canvas ?? createEmptyCanvas()),
          }
        : current,
    );
    setSuccess(null);
  }

  function validateCanvasLocally(
    canvas: PageBuilderCanvasConfig | null | undefined,
  ): string | null {
    if (!canvas) return null;
    if (canvas.rows.length > 50) {
      return "A canvas cannot contain more than 50 rows.";
    }
    const rowIds = new Set<string>();
    const columnIds = new Set<string>();
    const widgetIds = new Set<string>();
    for (const row of canvas.rows) {
      if (!row.id || rowIds.has(row.id)) {
        return "Row IDs must be present and unique.";
      }
      rowIds.add(row.id);
      if (!row.columns.length || row.columns.length > 6) {
        return "Each row must contain 1–6 columns.";
      }
      const widthTotal = row.columns.reduce(
        (total, column) => total + column.width,
        0,
      );
      if (Math.abs(widthTotal - 100) > 0.001) {
        return "Each row's column widths must total exactly 100.";
      }
      for (const column of row.columns) {
        if (!column.id || columnIds.has(column.id)) {
          return "Column IDs must be present and unique.";
        }
        columnIds.add(column.id);
        if (column.width < 10 || column.width > 100) {
          return "Column widths must be between 10 and 100.";
        }
        if (column.widgets.length > 20) {
          return "A column cannot contain more than 20 widgets.";
        }
        for (const widget of column.widgets) {
          if (!widget.id || widgetIds.has(widget.id)) {
            return "Widget IDs must be present and unique.";
          }
          widgetIds.add(widget.id);
        }
      }
    }
    return null;
  }

  function addCanvasRow(columnCount = 1) {
    updateCanvas((canvas) => ({
      ...canvas,
      rows: [
        ...canvas.rows,
        {
          id: createBuilderId("row"),
          columns: Array.from({ length: columnCount }, (_, index) => ({
            id: createBuilderId(`column-${index + 1}`),
            width: Math.round(100 / columnCount),
            widgets: [],
          })),
          gap: 16,
          background: null,
        },
      ],
    }));
  }

  function removeCanvasRow(rowId: string) {
    updateCanvas((canvas) => ({
      ...canvas,
      rows: canvas.rows.filter((row) => row.id !== rowId),
    }));
  }

  function moveCanvasRow(rowId: string, offset: -1 | 1) {
    updateCanvas((canvas) => {
      const index = canvas.rows.findIndex((row) => row.id === rowId);
      const target = index + offset;
      if (index < 0 || target < 0 || target >= canvas.rows.length) {
        return canvas;
      }
      const rows = [...canvas.rows];
      [rows[index], rows[target]] = [rows[target], rows[index]];
      return { ...canvas, rows };
    });
  }

  function addCanvasWidget(
    rowId: string,
    columnId: string,
    type: PageBuilderWidgetType,
  ) {
    const defaultSettings: Record<string, unknown> =
      type === "image-banner"
        ? { title: "", imageUrl: "", linkUrl: "", altText: "" }
        : type === "social-links"
          ? { label: "Follow us", socialLinks: [] }
          : type === "html-content"
            ? { title: "", content: "" }
            : type === "trending-news"
              ? { title: "Trending News", count: 8, sort: "newest" }
              : type === "latest-stories"
                ? {
                    title: "Latest News",
                    categoryId: "",
                    count: 8,
                    imageRatio: "16:9",
                    displayStyle: "grid",
                  }
                : {};
    updateCanvas((canvas) => ({
      ...canvas,
      rows: canvas.rows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              columns: row.columns.map((column) =>
                column.id === columnId
                  ? {
                      ...column,
                      widgets: [
                        ...column.widgets,
                        {
                          id: createBuilderId("widget"),
                          type,
                          settings: defaultSettings,
                        },
                      ],
                    }
                  : column,
              ),
            }
          : row,
      ),
    }));
  }

  function removeCanvasWidget(
    rowId: string,
    columnId: string,
    widgetId: string,
  ) {
    updateCanvas((canvas) => ({
      ...canvas,
      rows: canvas.rows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              columns: row.columns.map((column) =>
                column.id === columnId
                  ? {
                      ...column,
                      widgets: column.widgets.filter(
                        (widget) => widget.id !== widgetId,
                      ),
                    }
                  : column,
              ),
            }
          : row,
      ),
    }));
  }

  function updateCanvasWidgetSettings(
    rowId: string,
    columnId: string,
    widgetId: string,
    settings: Record<string, unknown>,
  ) {
    updateCanvas((canvas) => ({
      ...canvas,
      rows: canvas.rows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              columns: row.columns.map((column) =>
                column.id === columnId
                  ? {
                      ...column,
                      widgets: column.widgets.map((widget) =>
                        widget.id === widgetId
                          ? { ...widget, settings }
                          : widget,
                      ),
                    }
                  : column,
              ),
            }
          : row,
      ),
    }));
  }

  function moveCanvasWidget(
    sourceRowId: string,
    sourceColumnId: string,
    widgetId: string,
    targetRowId: string,
    targetColumnId: string,
  ) {
    updateCanvas((canvas) => {
      let moved: PageBuilderWidgetConfig | undefined;
      const rowsWithoutMoved = canvas.rows.map((row) => ({
        ...row,
        columns: row.columns.map((column) => {
          if (
            row.id !== sourceRowId ||
            column.id !== sourceColumnId
          ) {
            return column;
          }
          moved = column.widgets.find((widget) => widget.id === widgetId);
          return {
            ...column,
            widgets: column.widgets.filter(
              (widget) => widget.id !== widgetId,
            ),
          };
        }),
      }));
      if (!moved) return canvas;
      return {
        ...canvas,
        rows: rowsWithoutMoved.map((row) =>
          row.id === targetRowId
            ? {
                ...row,
                columns: row.columns.map((column) =>
                  column.id === targetColumnId
                    ? {
                        ...column,
                        widgets: [...column.widgets, moved as PageBuilderWidgetConfig],
                      }
                    : column,
                ),
              }
            : row,
        ),
      };
    });
  }

  function addCanvasColumn(rowId: string) {
    updateCanvas((canvas) => ({
      ...canvas,
      rows: canvas.rows.map((row) => {
        if (row.id !== rowId || row.columns.length >= 6) return row;
        const count = row.columns.length + 1;
        return {
          ...row,
          columns: [
            ...row.columns.map((column) => ({
              ...column,
              width: Math.round(100 / count),
            })),
            {
              id: createBuilderId("column"),
              width: Math.round(100 / count),
              widgets: [],
            },
          ],
        };
      }),
    }));
  }

  function removeCanvasColumn(rowId: string, columnId: string) {
    updateCanvas((canvas) => ({
      ...canvas,
      rows: canvas.rows.map((row) => {
        if (row.id !== rowId || row.columns.length <= 1) return row;
        const columns = row.columns.filter(
          (column) => column.id !== columnId,
        );
        const width = Math.round(100 / columns.length);
        return {
          ...row,
          columns: columns.map((column) => ({ ...column, width })),
        };
      }),
    }));
  }

  async function saveDraftLayout() {
    if (!layout) return;
    const canvasError = validateCanvasLocally(layout.canvas);
    if (canvasError) {
      setError(canvasError);
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      const updated = await apiFetch<HomepageLayoutConfig>(
        "/v1/admin/homepage-layout/draft",
        {
          method: "PUT",
          token,
          body: JSON.stringify({
            themeId: layout.themeId,
            locale: layout.locale,
            widgets: layout.widgets,
            breakingStories: parseBreakingStoriesText(breakingStoriesText),
            canvas: layout.canvas ?? createEmptyCanvas(),
          }),
        },
      );
      const normalized = {
        ...updated,
        canvas: parsePageBuilderCanvas(updated.canvas) ?? createEmptyCanvas(),
        publishedCanvas:
          parsePageBuilderCanvas(updated.publishedCanvas) ?? createEmptyCanvas(),
      };
      setLayout(normalized);
      setSavedLayout(normalized);
      setBreakingStoriesText(updated.breakingStories.join("\n"));
      setPreviewRevision((revision) => revision + 1);
      setSuccess("Homepage draft saved. The public website is unchanged.");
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

  async function publishLayout() {
    if (!layout) return;
    const canvasError = validateCanvasLocally(layout.canvas);
    if (canvasError) {
      setError(canvasError);
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      const updated = await apiFetch<HomepageLayoutConfig>(
        "/v1/admin/homepage-layout/publish",
        {
          method: "POST",
          token,
          body: JSON.stringify({
            themeId: layout.themeId,
            locale: layout.locale,
            widgets: layout.widgets,
            breakingStories: parseBreakingStoriesText(breakingStoriesText),
            canvas: layout.canvas ?? createEmptyCanvas(),
          }),
        },
      );
      const normalized = {
        ...updated,
        canvas: parsePageBuilderCanvas(updated.canvas) ?? createEmptyCanvas(),
        publishedCanvas:
          parsePageBuilderCanvas(updated.publishedCanvas) ?? createEmptyCanvas(),
      };
      setLayout(normalized);
      setSavedLayout(normalized);
      setBreakingStoriesText(updated.breakingStories.join("\n"));
      setPreviewRevision((revision) => revision + 1);
      setSuccess("Homepage draft published to your tenant website.");
    } catch (publishError) {
      setError(
        publishError instanceof Error
          ? publishError.message
          : "Could not publish homepage design.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function restorePublishedRevision(revisionId: string) {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      const updated = await apiFetch<HomepageLayoutConfig>(
        `/v1/admin/homepage-layout/revisions/${encodeURIComponent(revisionId)}/restore`,
        { method: "POST", token },
      );
      const normalized = {
        ...updated,
        canvas: parsePageBuilderCanvas(updated.canvas) ?? createEmptyCanvas(),
        publishedCanvas:
          parsePageBuilderCanvas(updated.publishedCanvas) ?? createEmptyCanvas(),
      };
      setLayout(normalized);
      setSavedLayout(normalized);
      setBreakingStoriesText(updated.breakingStories.join("\n"));
      setPreviewRevision((revision) => revision + 1);
      setSuccess("Published version restored to draft and public website.");
    } catch (restoreError) {
      setError(
        restoreError instanceof Error
          ? restoreError.message
          : "Could not restore published homepage.",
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
        canvas: layout.canvas,
      }) !==
        JSON.stringify({
          themeId: savedLayout.themeId,
          locale: savedLayout.locale,
          widgets: savedLayout.widgets,
          breakingStories: savedLayout.breakingStories,
          canvas: savedLayout.canvas,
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
        canvas: layout.canvas ?? null,
        publishedCanvas: layout.publishedCanvas ?? null,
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
            type="button"
            variant="outline"
            onClick={() => void saveDraftLayout()}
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
            Save Draft
          </Button>
          <Button
            type="button"
            onClick={() => void publishLayout()}
            disabled={
              !layout ||
              loading ||
              saving ||
              !breakingStoriesValid ||
              !hasVisibleStories
            }
          >
            {saving ? (
              <LoaderCircle className="mr-2 size-4 animate-spin" />
            ) : (
              <Save className="mr-2 size-4" />
            )}
            Publish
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
                          usePublishedCanvas={false}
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
                  <CardTitle className="text-base">Page Builder Canvas</CardTitle>
                  <CardDescription>
                    Build a tenant-specific homepage with rows, columns, and
                    approved widgets. Publish applies the canvas to the public
                    website.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" onClick={() => addCanvasRow(1)}>
                      <Plus className="mr-2 size-4" />
                      Add 1-column row
                    </Button>
                    <Button type="button" variant="outline" onClick={() => addCanvasRow(2)}>
                      <Plus className="mr-2 size-4" />
                      Add 2-column row
                    </Button>
                    <Button type="button" variant="outline" onClick={() => addCanvasRow(3)}>
                      <Plus className="mr-2 size-4" />
                      Add 3-column row
                    </Button>
                  </div>

                  <div className="space-y-4">
                    {(layout.canvas?.rows ?? []).map((row, rowIndex) => (
                      <section
                        key={row.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <div className="text-sm font-semibold">
                            Row {rowIndex + 1}
                          </div>
                          <div className="flex gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              disabled={rowIndex === 0}
                              onClick={() => moveCanvasRow(row.id, -1)}
                              aria-label="Move row up"
                            >
                              <ArrowUp className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              disabled={
                                rowIndex === (layout.canvas?.rows.length ?? 0) - 1
                              }
                              onClick={() => moveCanvasRow(row.id, 1)}
                              aria-label="Move row down"
                            >
                              <ArrowDown className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              onClick={() => addCanvasColumn(row.id)}
                              disabled={row.columns.length >= 6}
                              aria-label="Add column"
                            >
                              <Plus className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              onClick={() => removeCanvasRow(row.id)}
                              aria-label="Delete row"
                            >
                              <Trash2 className="size-4 text-destructive" />
                            </Button>
                          </div>
                        </div>

                        <div
                          className="grid gap-3"
                          style={{
                            gridTemplateColumns: `repeat(${row.columns.length}, minmax(0, 1fr))`,
                          }}
                        >
                          {row.columns.map((column, columnIndex) => (
                            <div
                              key={column.id}
                              className="min-w-0 rounded-lg border bg-white p-3 dark:bg-slate-900"
                              onDragOver={(event) => event.preventDefault()}
                              onDrop={(event) => {
                                event.preventDefault();
                                try {
                                  const payload = JSON.parse(
                                    event.dataTransfer.getData(
                                      "application/x-page-widget",
                                    ),
                                  ) as {
                                    rowId: string;
                                    columnId: string;
                                    widgetId: string;
                                  };
                                  moveCanvasWidget(
                                    payload.rowId,
                                    payload.columnId,
                                    payload.widgetId,
                                    row.id,
                                    column.id,
                                  );
                                } catch {
                                  setError("Could not move the widget.");
                                }
                              }}
                            >
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-muted-foreground">
                                  Column {columnIndex + 1}
                                </span>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  disabled={row.columns.length <= 1}
                                  onClick={() =>
                                    removeCanvasColumn(row.id, column.id)
                                  }
                                  aria-label="Delete column"
                                >
                                  <Trash2 className="size-3.5 text-destructive" />
                                </Button>
                              </div>

                              <label className="grid gap-1 text-xs font-medium">
                                Add widget
                                <select
                                  defaultValue=""
                                  onChange={(event) => {
                                    if (!event.target.value) return;
                                    addCanvasWidget(
                                      row.id,
                                      column.id,
                                      event.target.value as PageBuilderWidgetType,
                                    );
                                    event.target.value = "";
                                  }}
                                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                                >
                                  <option value="" disabled>
                                    Choose a widget
                                  </option>
                                  {PAGE_BUILDER_WIDGET_TYPES.map((type) => (
                                    <option key={type} value={type}>
                                      {type.replaceAll("-", " ")}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <div className="mt-3 space-y-2">
                                {column.widgets.map((widget) => (
                                  <div
                                    key={widget.id}
                                    className="space-y-2 rounded-md border px-2 py-2"
                                    draggable
                                    onDragStart={(event) => {
                                      event.dataTransfer.effectAllowed = "move";
                                      event.dataTransfer.setData(
                                        "application/x-page-widget",
                                        JSON.stringify({
                                          rowId: row.id,
                                          columnId: column.id,
                                          widgetId: widget.id,
                                        }),
                                      );
                                    }}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="min-w-0 truncate text-sm font-medium">
                                        {widget.type.replaceAll("-", " ")}
                                      </span>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        onClick={() =>
                                          removeCanvasWidget(
                                            row.id,
                                            column.id,
                                            widget.id,
                                          )
                                        }
                                        aria-label={`Remove ${widget.type} widget`}
                                      >
                                        <Trash2 className="size-3.5 text-destructive" />
                                      </Button>
                                    </div>
                                    {widget.type === "image-banner" ? (
                                      <div className="grid gap-2">
                                        <label className="grid gap-1 text-[11px]">
                                          Image URL
                                          <input
                                            value={String(widget.settings.imageUrl ?? "")}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                imageUrl: event.target.value,
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                            placeholder="https://..."
                                          />
                                        </label>
                                        <label className="grid gap-1 text-[11px]">
                                          Alt text
                                          <input
                                            value={String(widget.settings.altText ?? "")}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                altText: event.target.value,
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                          />
                                        </label>
                                        <label className="grid gap-1 text-[11px]">
                                          Banner title
                                          <input
                                            value={String(widget.settings.title ?? "")}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                title: event.target.value,
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                          />
                                        </label>
                                        <label className="grid gap-1 text-[11px]">
                                          Click link
                                          <input
                                            value={String(widget.settings.linkUrl ?? "")}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                linkUrl: event.target.value,
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                            placeholder="https://..."
                                          />
                                        </label>
                                      </div>
                                    ) : null}

                                    {widget.type === "social-links" ? (
                                      <div className="grid gap-2">
                                        {(["Facebook", "X", "Instagram", "YouTube", "LinkedIn"] as const).map((platform) => {
                                          const links = Array.isArray(widget.settings.socialLinks)
                                            ? (widget.settings.socialLinks as Array<{label:string;url:string}>)
                                            : [];
                                          const link = links.find((item) => item.label === platform);
                                          return (
                                            <label key={platform} className="grid gap-1 text-[11px]">
                                              {platform} URL
                                              <input
                                                value={link?.url ?? ""}
                                                onChange={(event) =>
                                                  updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                    ...widget.settings,
                                                    socialLinks: [
                                                      ...links.filter((item) => item.label !== platform),
                                                      ...(event.target.value
                                                        ? [{ label: platform, url: event.target.value }]
                                                        : []),
                                                    ],
                                                  })
                                                }
                                                className="h-8 rounded border px-2 text-xs"
                                                placeholder="https://..."
                                              />
                                            </label>
                                          );
                                        })}
                                      </div>
                                    ) : null}

                                    {widget.type === "html-content" ? (
                                      <div className="grid gap-2">
                                        <label className="grid gap-1 text-[11px]">
                                          Section title
                                          <input
                                            value={String(widget.settings.title ?? "")}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                title: event.target.value,
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                          />
                                        </label>
                                        <div className="max-h-[260px] overflow-auto">
                                          <RichTextEditor
                                            content={String(widget.settings.content ?? "")}
                                            placeholder="Add rich widget content..."
                                            className="max-h-[260px]"
                                            onChange={(html) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                content: html,
                                              })
                                            }
                                          />
                                        </div>
                                      </div>
                                    ) : null}

                                    {widget.type === "trending-news" ? (
                                      <div className="grid gap-2">
                                        <label className="grid gap-1 text-[11px]">
                                          Widget title
                                          <input
                                            value={String(widget.settings.title ?? "Trending News")}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                title: event.target.value,
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                          />
                                        </label>
                                        <label className="grid gap-1 text-[11px]">
                                          Story count
                                          <input
                                            type="number"
                                            min={1}
                                            max={20}
                                            value={Number(widget.settings.count ?? 8)}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                count: Math.max(1, Math.min(20, Number(event.target.value))),
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                          />
                                        </label>
                                        <label className="grid gap-1 text-[11px]">
                                          Sort
                                          <select
                                            value={String(widget.settings.sort ?? "newest")}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                sort: event.target.value,
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                          >
                                            <option value="newest">Newest first</option>
                                            <option value="popular">Popular first</option>
                                          </select>
                                        </label>
                                      </div>
                                    ) : null}

                                    {widget.type === "latest-stories" ? (
                                      <div className="grid gap-2">
                                        <label className="grid gap-1 text-[11px]">
                                          Widget title
                                          <input
                                            value={String(widget.settings.title ?? "Latest News")}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                title: event.target.value,
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                          />
                                        </label>
                                        <label className="grid gap-1 text-[11px]">
                                          Category
                                          <select
                                            value={String(widget.settings.categoryId ?? "")}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                categoryId: event.target.value,
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                          >
                                            <option value="">All categories</option>
                                            {categoryOptions.map((category) => (
                                              <option key={category.id} value={category.id}>
                                                {category.parentName ? `${category.parentName} › ` : ""}{category.name}
                                              </option>
                                            ))}
                                          </select>
                                        </label>
                                        <label className="grid gap-1 text-[11px]">
                                          Story count
                                          <input
                                            type="number"
                                            min={1}
                                            max={20}
                                            value={Number(widget.settings.count ?? 8)}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                count: Math.max(1, Math.min(20, Number(event.target.value))),
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                          />
                                        </label>
                                        <label className="grid gap-1 text-[11px]">
                                          Image ratio
                                          <select
                                            value={String(widget.settings.imageRatio ?? "16:9")}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                imageRatio: event.target.value,
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                          >
                                            <option value="16:9">16:9</option>
                                            <option value="4:3">4:3</option>
                                            <option value="1:1">Square</option>
                                          </select>
                                        </label>
                                        <label className="grid gap-1 text-[11px]">
                                          Display style
                                          <select
                                            value={String(widget.settings.displayStyle ?? "grid")}
                                            onChange={(event) =>
                                              updateCanvasWidgetSettings(row.id, column.id, widget.id, {
                                                ...widget.settings,
                                                displayStyle: event.target.value,
                                              })
                                            }
                                            className="h-8 rounded border px-2 text-xs"
                                          >
                                            <option value="grid">Grid</option>
                                            <option value="cards">Cards</option>
                                          </select>
                                        </label>
                                      </div>
                                    ) : null}
                                  </div>
                                ))}
                                {column.widgets.length === 0 ? (
                                  <p className="rounded-md border border-dashed px-2 py-3 text-center text-xs text-muted-foreground">
                                    Drop or add a widget here
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    ))}
                    {(layout.canvas?.rows.length ?? 0) === 0 ? (
                      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                        No canvas rows yet. Add a row to start designing.
                      </p>
                    ) : null}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="grid gap-2 text-sm font-medium">
                      Canvas background
                      <input
                        type="color"
                        value="#ffffff"
                        onChange={(event) =>
                          updateCanvas((canvas) => ({
                            ...canvas,
                            customCss:
                              `${canvas.customCss?.replace(/\.tenant-canvas\s*\{[^}]*\}/gi, "").trim()} .tenant-canvas { background-color: ${event.target.value}; }`,
                          }))
                        }
                        className="h-10 w-full rounded-md border border-input bg-background p-1"
                      />
                    </label>
                    <label className="grid gap-2 text-sm font-medium">
                      Widget radius
                      <select
                        defaultValue="8px"
                        onChange={(event) =>
                          updateCanvas((canvas) => ({
                            ...canvas,
                            customCss:
                              `${canvas.customCss?.replace(/\.tenant-widget\s*\{[^}]*\}/gi, "").trim()} .tenant-widget { border-radius: ${event.target.value}; }`,
                          }))
                        }
                        className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                      >
                        <option value="0px">Square</option>
                        <option value="8px">Rounded</option>
                        <option value="16px">Large radius</option>
                      </select>
                    </label>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Visual tokens are converted into tenant-scoped CSS.
                    External resources and executable CSS are not allowed.
                  </p>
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
                  <section className="space-y-3 rounded-xl border p-4 md:col-span-2">
                    <div>
                      <h2 className="font-semibold">Published versions</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Restore an earlier published homepage. Restoration
                        updates both draft and public published versions.
                      </p>
                    </div>
                    {publishRevisions.length ? (
                      <div className="space-y-2">
                        {publishRevisions.map((revision) => (
                          <div
                            key={revision.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2"
                          >
                            <div>
                              <p className="text-sm font-medium">
                                {new Date(revision.publishedAt).toLocaleString()}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {revision.themeId} · {revision.locale} ·{" "}
                                {revision.widgets.filter((item) => item.enabled).length}{" "}
                                enabled sections
                              </p>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              disabled={saving}
                              onClick={() =>
                                void restorePublishedRevision(revision.id)
                              }
                            >
                              Restore
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No published homepage versions yet.
                      </p>
                    )}
                  </section>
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
