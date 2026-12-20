"use client";

import { useEffect, useRef, useState } from "react";
import {
  Copy,
  Monitor,
  MoveDown,
  MoveUp,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
} from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import {
  PAGE_BUILDER_WIDGET_TYPES,
  WIDGET_REGISTRY,
  getWidgetRegistryEntry,
  type PageBuilderCanvasConfig,
  type PageBuilderWidgetType,
  type PageBuilderRowConfig,
} from "@/components/page-builder/widget-registry";
import type { PublicWidgetContext } from "@/components/page-builder/widget-registry";
import type { TenantNewsStory } from "@/lib/tenant-news-stories";

interface BuilderArticle {
  slug: string;
  title: string;
  summary: string | null;
  subtitle: string | null;
  imageUrl: string | null;
  tags?: string[];
  postType: string;
  status: string;
  publishedAt: string | null;
  createdAt: string;
  author?: { name?: string | null } | null;
  categories: Array<{
    id: string;
    name: string;
    slug: string;
    parentId: string | null;
    parentName: string | null;
    parentSlug?: string | null;
  }>;
}

type VisualTargetType =
  | "homepage"
  | "article"
  | "category"
  | "static"
  | "contact"
  | "about";

interface RevisionRow {
  id: string;
  targetType: VisualTargetType;
  targetId: string;
  title: string;
  publishedCanvas: PageBuilderCanvasConfig;
  publishedAt: string;
}

const WIDGET_CATEGORIES = [
  "News",
  "Editorial",
  "Categories",
  "Media",
  "Branding",
  "Advertising",
  "Navigation",
  "Content",
] as const;

function createId(prefix: string) {
  return `${prefix}-${typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
}

function emptyCanvas(): PageBuilderCanvasConfig {
  return {
    rows: [
      {
        id: createId("row"),
        gap: 16,
        background: null,
        columns: [
          {
            id: createId("column"),
            width: 100,
            widgets: [],
          },
        ],
      },
    ],
    customCss: "",
  };
}

function cloneCanvas(canvas: PageBuilderCanvasConfig): PageBuilderCanvasConfig {
  return JSON.parse(JSON.stringify(canvas)) as PageBuilderCanvasConfig;
}

export default function ProfessionalPageBuilder() {
  const { getToken } = useAuth();
  const [targetType, setTargetType] =
    useState<VisualTargetType>("homepage");
  const [targetId, setTargetId] = useState("home");
  const [title, setTitle] = useState("Homepage");
  const [canvas, setCanvas] = useState<PageBuilderCanvasConfig>(emptyCanvas);
  const [undoStack, setUndoStack] = useState<PageBuilderCanvasConfig[]>([]);
  const [redoStack, setRedoStack] = useState<PageBuilderCanvasConfig[]>([]);
  const [copiedRow, setCopiedRow] =
    useState<PageBuilderRowConfig | null>(null);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null);
  const [viewport, setViewport] =
    useState<"desktop" | "tablet" | "mobile">("desktop");
  const [revisions, setRevisions] = useState<RevisionRow[]>([]);
  const [previewStories, setPreviewStories] = useState<TenantNewsStory[]>([]);
  const [loadingPage, setLoadingPage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const categoryOptions = useRef<Array<{ id: string; name: string; parentName: string | null }>>([]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getToken();
        const [categories, articles] = await Promise.all([
          apiFetch<Array<{ id: string; name: string; parentName: string | null }>>(
            "/v1/admin/categories",
            { token },
          ),
          apiFetch<BuilderArticle[]>("/v1/admin/articles", { token }),
        ]);
        if (active) {
          categoryOptions.current = categories;
          setPreviewStories(
            articles
              .filter((article) => article.status === "PUBLISHED")
              .map((article) => {
                const category =
                  article.categories.find((item) => item.parentId) ??
                  article.categories[0];
                const fallbackCategory = article.postType || "News";
                return {
                  categoryId:
                    category?.parentId ?? category?.id ?? fallbackCategory,
                  categoryIds: article.categories.map((item) => item.id),
                  category:
                    category?.parentName ?? category?.name ?? fallbackCategory,
                  subcategory: category?.parentId ? category.name : null,
                  title: article.title,
                  summary: article.subtitle || article.summary,
                  image: article.imageUrl,
                  date: article.publishedAt ?? article.createdAt,
                  href: `/articles/${encodeURIComponent(article.slug)}`,
                  authorName: article.author?.name ?? null,
                  postType: article.postType,
                  tags: article.tags ?? [],
                  categorySlug: category?.parentSlug ?? category?.slug,
                };
              }),
          );
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load preview content.",
          );
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [getToken]);

  useEffect(() => {
    if (!targetType || !targetId) return;
    let active = true;
    setLoadingPage(true);
    setError(null);
    void (async () => {
      try {
        const token = await getToken();
        const [config, rows] = await Promise.all([
          apiFetch<{ pages: Array<Record<string, unknown>> }>(
            "/v1/admin/website-config",
            { token },
          ),
          apiFetch<RevisionRow[]>(
            `/v1/admin/website-config/visual/revisions?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`,
            { token },
          ),
        ]);
        if (!active) return;
        setRevisions(rows);
        setUndoStack([]);
        setRedoStack([]);
        setCopiedRow(null);
        setSelectedRowId(null);
        setSelectedWidgetId(null);
        const page = config.pages.find(
          (item) =>
            item.targetType === targetType &&
            item.targetId === targetId,
        );
        if (page) {
          setTitle(typeof page.title === "string" ? page.title : targetId);
          const draft = page.draftCanvas as PageBuilderCanvasConfig | undefined;
          setCanvas(draft?.rows ? cloneCanvas(draft) : emptyCanvas());
        } else {
          setCanvas(emptyCanvas());
        }
      } catch {
        if (active) {
          setRevisions([]);
          setError("Could not load this page's draft and revisions.");
        }
      } finally {
        if (active) setLoadingPage(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [getToken, targetType, targetId]);

  function commit(next: PageBuilderCanvasConfig) {
    setUndoStack((current) => [...current.slice(-39), cloneCanvas(canvas)]);
    setRedoStack([]);
    setCanvas(cloneCanvas(next));
  }

  function undo() {
    if (!undoStack.length) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((current) => current.slice(0, -1));
    setRedoStack((current) => [...current, cloneCanvas(canvas)]);
    setCanvas(cloneCanvas(previous));
  }

  function redo() {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((current) => current.slice(0, -1));
    setUndoStack((current) => [...current, cloneCanvas(canvas)]);
    setCanvas(cloneCanvas(next));
  }

  function addRow(columnCount = 1) {
    const columnWidth = Math.floor(100 / columnCount);
    commit({
      ...canvas,
      rows: [
        ...canvas.rows,
        {
          id: createId("row"),
          gap: 16,
          background: null,
          columns: Array.from({ length: columnCount }, (_, index) => ({
            id: createId(`column-${index + 1}`),
            width:
              index === columnCount - 1
                ? 100 - columnWidth * (columnCount - 1)
                : columnWidth,
            widgets: [],
          })),
        },
      ],
    });
  }

  function addWidget(rowId: string, columnId: string, type: PageBuilderWidgetType) {
    const entry = getWidgetRegistryEntry(type);
    commit({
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
                          id: createId("widget"),
                          type,
                          version: entry?.version ?? 1,
                          settings: { ...(entry?.defaultSettings ?? {}) },
                        },
                      ],
                    }
                  : column,
              ),
            }
          : row,
      ),
    });
  }

  function duplicateRow(rowId: string) {
    commit({
      ...canvas,
      rows: canvas.rows.flatMap((row) => {
        if (row.id !== rowId) return [row];
        const duplicate = JSON.parse(JSON.stringify(row)) as typeof row;
        duplicate.id = createId("row");
        duplicate.columns = duplicate.columns.map((column) => ({
          ...column,
          id: createId("column"),
          widgets: column.widgets.map((widget) => ({
            ...widget,
            id: createId("widget"),
          })),
        }));
        return [row, duplicate];
      }),
    });
  }

  function moveRow(rowId: string, direction: -1 | 1) {
    const index = canvas.rows.findIndex((row) => row.id === rowId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= canvas.rows.length) return;
    const rows = [...canvas.rows];
    [rows[index], rows[target]] = [rows[target], rows[index]];
    commit({
      ...canvas,
      rows,
    });
  }

  function copyRow(rowId: string) {
    const row = canvas.rows.find((item) => item.id === rowId);
    if (row) setCopiedRow(cloneCanvas({ rows: [row], customCss: "" }).rows[0]);
  }

  function pasteRow() {
    if (!copiedRow) return;
    const duplicate = JSON.parse(JSON.stringify(copiedRow)) as typeof copiedRow;
    duplicate.id = createId("row");
    duplicate.columns = duplicate.columns.map((column) => ({
      ...column,
      id: createId("column"),
      widgets: column.widgets.map((widget) => ({
        ...widget,
        id: createId("widget"),
      })),
    }));
    commit({ ...canvas, rows: [...canvas.rows, duplicate] });
  }

  function removeRow(rowId: string) {
    commit({
      ...canvas,
      rows: canvas.rows.filter((row) => row.id !== rowId),
    });
  }

  async function saveDraft() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch(
        "/v1/admin/website-config/visual/draft",
        {
          method: "PUT",
          token,
          body: JSON.stringify({
            targetType,
            targetId,
            title,
            draftCanvas: canvas,
          }),
        },
      );
      setSuccess("Draft saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save draft.");
    } finally {
      setSaving(false);
    }
  }

  async function publish() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      await apiFetch<{ publishedCanvas: PageBuilderCanvasConfig }>(
        "/v1/admin/website-config/visual/publish",
        {
          method: "POST",
          token,
          body: JSON.stringify({
            targetType,
            targetId,
            title,
            draftCanvas: canvas,
          }),
        },
      );
      setSuccess("Website page published.");
      const rows = await apiFetch<RevisionRow[]>(
        `/v1/admin/website-config/visual/revisions?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`,
        { token },
      );
      setRevisions(rows);
    } catch (publishError) {
      setError(publishError instanceof Error ? publishError.message : "Could not publish.");
    } finally {
      setSaving(false);
    }
  }

  async function restoreRevision(revisionId: string) {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await getToken();
      const result = await apiFetch<{
        title: string;
        publishedCanvas: PageBuilderCanvasConfig;
      }>(
        `/v1/admin/website-config/visual/revisions/${encodeURIComponent(revisionId)}/restore`,
        { method: "POST", token },
      );
      commit(result.publishedCanvas);
      setTitle(result.title);
      setRevisions(
        await apiFetch<RevisionRow[]>(
          `/v1/admin/website-config/visual/revisions?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`,
          { token },
        ),
      );
      setSuccess("Revision restored.");
    } catch (restoreError) {
      setError(restoreError instanceof Error ? restoreError.message : "Could not restore revision.");
    } finally {
      setSaving(false);
    }
  }

  const canvasWidth =
    viewport === "mobile"
      ? "max-w-[390px]"
      : viewport === "tablet"
        ? "max-w-[768px]"
        : "max-w-[1180px]";

  const selectedWidget = canvas.rows
    .flatMap((row) => row.columns)
    .flatMap((column) => column.widgets)
    .find((widget) => widget.id === selectedWidgetId);
  const categoryGroups = Array.from(
    previewStories.reduce((groups, story) => {
      const group = groups.get(story.categoryId) ?? {
        category: story.category,
        slug: story.categorySlug,
        stories: [],
      };
      group.stories.push(story);
      groups.set(story.categoryId, group);
      return groups;
    }, new Map<
      string,
      { category: string; slug?: string; stories: TenantNewsStory[] }
    >()),
  ) as PublicWidgetContext["categoryGroups"];
  const previewContext: PublicWidgetContext = {
    newsStories: previewStories,
    breakingStories: previewStories.slice(0, 3).map((story) => story.title),
    featuredStory: previewStories[0],
    categoryGroups,
  };

  return (
    <div className="h-[calc(100vh-7.5rem)] min-h-[680px] overflow-hidden rounded-xl border bg-slate-100 dark:bg-slate-950">
      <div className="flex h-14 items-center justify-between border-b bg-white px-3 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <select
            value={targetType}
            onChange={(event) => setTargetType(event.target.value as VisualTargetType)}
            className="h-9 rounded-md border px-2 text-sm"
          >
            <option value="homepage">Homepage</option>
            <option value="article">Article</option>
            <option value="category">Category</option>
            <option value="static">Static</option>
            <option value="contact">Contact</option>
            <option value="about">About</option>
          </select>
          <input
            value={targetId}
            onChange={(event) => setTargetId(event.target.value)}
            className="h-9 w-28 rounded-md border px-2 text-sm"
          />
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="h-9 w-44 rounded-md border px-2 text-sm"
          />
        </div>
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="icon-sm" onClick={undo} disabled={!undoStack.length} aria-label="Undo"><Undo2 className="size-4" /></Button>
          <Button type="button" variant="ghost" size="icon-sm" onClick={redo} disabled={!redoStack.length} aria-label="Redo"><Redo2 className="size-4" /></Button>
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => setViewport("desktop")} aria-label="Desktop preview"><Monitor className="size-4" /></Button>
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => setViewport("tablet")} aria-label="Tablet preview"><Tablet className="size-4" /></Button>
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => setViewport("mobile")} aria-label="Mobile preview"><Smartphone className="size-4" /></Button>
          <Button type="button" variant="outline" onClick={() => void saveDraft()} disabled={saving || loadingPage}><Save className="mr-2 size-4" />Save Draft</Button>
          <Button type="button" onClick={() => void publish()} disabled={saving || loadingPage}>Publish</Button>
        </div>
      </div>

      {(error || success) ? (
        <div className={`absolute left-1/2 top-16 z-50 -translate-x-1/2 rounded-md px-3 py-2 text-sm ${error ? "bg-red-600 text-white" : "bg-emerald-600 text-white"}`}>
          {error ?? success}
        </div>
      ) : null}

      <div className="grid h-[calc(100%-3.5rem)] grid-cols-[260px_minmax(0,1fr)_280px]">
        <aside className="overflow-y-auto border-r bg-white p-3 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><PanelLeft className="size-4" />Sections & Widgets</div>
          <p className="mt-3 text-xs font-semibold uppercase text-muted-foreground">
            Layout
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => addRow(1)}>1 Column</Button>
            <Button type="button" variant="outline" onClick={() => addRow(2)}>2 Columns</Button>
            <Button type="button" variant="outline" onClick={() => addRow(3)}>3 Columns</Button>
            <Button type="button" variant="outline" onClick={() => addRow(4)}>4 Columns</Button>
          </div>
          <div className="mt-4 space-y-2">
            {WIDGET_CATEGORIES.map((category) => {
              const widgets = PAGE_BUILDER_WIDGET_TYPES.filter(
                (type) => WIDGET_REGISTRY[type].category === category,
              );
              return widgets.length ? (
                <section key={category} className="grid gap-2">
                  <p className="pt-2 text-xs font-semibold uppercase text-muted-foreground">
                    {category}
                  </p>
                  {widgets.map((type) => (
                    <button
                      key={type}
                      type="button"
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "copy";
                        event.dataTransfer.setData(
                          "application/x-page-widget-type",
                          type,
                        );
                      }}
                      onClick={() => {
                        const row =
                          canvas.rows.find(
                            (item) => item.id === selectedRowId,
                          ) ?? canvas.rows[0];
                        if (!row) {
                          const entry = getWidgetRegistryEntry(type);
                          commit({
                            ...canvas,
                            rows: [
                              ...canvas.rows,
                              {
                                id: createId("row"),
                                gap: 16,
                                background: null,
                                columns: [
                                  {
                                    id: createId("column"),
                                    width: 100,
                                    widgets: [
                                      {
                                        id: createId("widget"),
                                        type,
                                        version: entry?.version ?? 1,
                                        settings: {
                                          ...(entry?.defaultSettings ?? {}),
                                        },
                                      },
                                    ],
                                  },
                                ],
                              },
                            ],
                          });
                          return;
                        }
                        const column = row.columns[0];
                        addWidget(row.id, column.id, type);
                      }}
                      className="flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Plus className="size-3.5" />
                      {WIDGET_REGISTRY[type].displayName}
                    </button>
                  ))}
                </section>
              ) : null;
            })}
          </div>
          <div className="mt-5 border-t pt-3">
            <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Revisions</p>
            {revisions.map((revision) => (
              <button
                key={revision.id}
                type="button"
                onClick={() => void restoreRevision(revision.id)}
                className="mb-1 flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span>{new Date(revision.publishedAt).toLocaleString()}</span>
                <RotateCcw className="size-3.5" />
              </button>
            ))}
          </div>
        </aside>

        <main className="overflow-auto bg-slate-200 p-4 dark:bg-slate-800">
          {loadingPage ? (
            <p className="mx-auto mb-3 max-w-[1180px] text-sm text-muted-foreground">
              Loading saved page...
            </p>
          ) : null}
          <div className={`mx-auto min-h-[600px] bg-white transition-all ${canvasWidth}`}>
            {canvas.rows.map((row) => (
              <section
                key={row.id}
                onClick={() => setSelectedRowId(row.id)}
                className={`tenant-canvas-row relative border-b p-3 ${
                  selectedRowId === row.id ? "ring-2 ring-blue-500" : ""
                }`}
                style={{
                  gap: `${row.gap ?? 16}px`,
                  background: row.background ?? undefined,
                }}
              >
                <div className="absolute right-2 top-2 z-10 flex gap-1">
                  <Button type="button" variant="outline" size="icon-sm" onClick={() => moveRow(row.id, -1)} aria-label="Move section up"><MoveUp className="size-3.5" /></Button>
                  <Button type="button" variant="outline" size="icon-sm" onClick={() => moveRow(row.id, 1)} aria-label="Move section down"><MoveDown className="size-3.5" /></Button>
                  <Button type="button" variant="outline" size="icon-sm" onClick={() => duplicateRow(row.id)} aria-label="Duplicate section"><Copy className="size-3.5" /></Button>
                  <Button type="button" variant="outline" size="icon-sm" onClick={() => copyRow(row.id)} aria-label="Copy section"><Copy className="size-3.5" /></Button>
                  <Button type="button" variant="outline" size="icon-sm" onClick={() => removeRow(row.id)} aria-label="Delete section"><Trash2 className="size-3.5 text-destructive" /></Button>
                </div>
                {row.columns.map((column) => (
                  <div
                    key={column.id}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      const type =
                        event.dataTransfer.getData(
                          "application/x-page-widget-type",
                        ) as PageBuilderWidgetType;
                      if (
                        PAGE_BUILDER_WIDGET_TYPES.includes(type)
                      ) {
                        addWidget(row.id, column.id, type);
                      }
                    }}
                    className="tenant-canvas-column min-h-28 rounded border border-dashed bg-slate-50 p-2"
                    style={{ flexBasis: `${column.width}%` }}
                  >
                    {column.widgets.map((widget) => {
                      const entry = getWidgetRegistryEntry(widget.type);
                      const rendered = entry?.PublicRenderer(
                        widget,
                        previewContext,
                      );
                      return (
                      <div
                        key={widget.id}
                        role="button"
                        tabIndex={0}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setSelectedWidgetId(widget.id);
                          setSelectedRowId(row.id);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedWidgetId(widget.id);
                            setSelectedRowId(row.id);
                          }
                        }}
                        className={`mb-2 w-full rounded border bg-white p-3 text-left text-sm ${
                          selectedWidgetId === widget.id
                            ? "border-blue-500 ring-2 ring-blue-200"
                            : "border-slate-200"
                        }`}
                      >
                        {rendered ?? (
                          <span className="text-xs text-muted-foreground">
                            {WIDGET_REGISTRY[widget.type].displayName} preview
                            appears when it has content or settings.
                          </span>
                        )}
                      </div>
                    );
                    })}
                  </div>
                ))}
              </section>
            ))}
            {copiedRow ? (
              <div className="p-3">
                <Button type="button" variant="outline" onClick={pasteRow}>
                  <Copy className="mr-2 size-4" />
                  Paste copied section
                </Button>
              </div>
            ) : null}
          </div>
        </main>

        <aside className="overflow-y-auto border-l bg-white p-3 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><PanelRight className="size-4" />Component Settings</div>
          {selectedWidget ? (
            (() => {
              const entry = getWidgetRegistryEntry(selectedWidget.type);
              if (!entry) return null;
              const EditorComponent = entry.Editor;
              return (
                <EditorComponent
                  widget={selectedWidget}
                  categoryOptions={categoryOptions.current}
                  onChange={(settings) =>
                    commit({
                      ...canvas,
                      rows: canvas.rows.map((row) => ({
                        ...row,
                        columns: row.columns.map((column) => ({
                          ...column,
                          widgets: column.widgets.map((widget) =>
                            widget.id === selectedWidget.id
                              ? { ...widget, settings }
                              : widget,
                          ),
                        })),
                      })),
                    })
                  }
                />
              );
            })()
          ) : (
            <p className="text-sm text-muted-foreground">
              Select a section or widget to edit its settings.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
