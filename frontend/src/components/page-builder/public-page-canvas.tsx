"use client";

import type { PageBuilderCanvasConfig } from "@/lib/homepage-layout";
import type { TenantNewsStory } from "@/lib/tenant-news-stories";
import { getWidgetRegistryEntry } from "./widget-registry";

export function PublicPageCanvas({
  canvas,
  newsStories,
  breakingStories = [],
  featuredStory,
  categoryGroups = [],
  className = "",
}: {
  canvas: PageBuilderCanvasConfig;
  newsStories: TenantNewsStory[];
  breakingStories?: string[];
  featuredStory?: TenantNewsStory;
  categoryGroups?: Array<
    [string, { category: string; stories: TenantNewsStory[] }]
  >;
  className?: string;
}) {
  return (
    <div className={`tenant-canvas ${className}`}>
      {canvas.customCss ? <style>{canvas.customCss}</style> : null}
      {canvas.rows.map((row) => (
        <section
          key={row.id}
          className="tenant-canvas-row news-shell"
          style={{
            gap: `${row.gap ?? 16}px`,
            background: row.background ?? undefined,
          }}
        >
          {row.columns.map((column) => (
            <div
              key={column.id}
              className="tenant-canvas-column"
              style={{ flexBasis: `${column.width}%` }}
            >
              {column.widgets.map((widget) => {
                const entry = getWidgetRegistryEntry(widget.type);
                if (!entry) return null;
                return (
                  <div key={widget.id}>
                    {entry.PublicRenderer(widget, {
                      newsStories,
                      breakingStories,
                      featuredStory,
                      categoryGroups,
                    })}
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
