"use client";

import { useMemo } from "react";
import { CheckSquare, Shield } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface CatalogPermission {
  key: string;
  module: string;
  label: string;
  description?: string | null;
}

export interface RoleTemplateSummary {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  isSystem?: boolean;
  memberCount?: number;
  permissions: string[];
}

export interface PermissionMatrixProps {
  catalog: CatalogPermission[];
  selected: string[];
  onChange?: (next: string[]) => void;
  readOnly?: boolean;
}

export function PermissionMatrix({
  catalog,
  selected,
  onChange,
  readOnly = false,
}: PermissionMatrixProps) {
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const grouped = useMemo(() => {
    const map = new Map<string, CatalogPermission[]>();
    for (const perm of catalog) {
      const existing = map.get(perm.module) ?? [];
      existing.push(perm);
      map.set(perm.module, existing);
    }
    return Array.from(map.entries());
  }, [catalog]);

  function togglePermission(key: string) {
    if (readOnly || !onChange) {
      return;
    }
    const next = new Set(selected);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onChange(Array.from(next).sort());
  }

  function toggleModule(perms: CatalogPermission[]) {
    if (readOnly || !onChange) {
      return;
    }
    const next = new Set(selected);
    const allSelected = perms.every((p) => next.has(p.key));
    for (const p of perms) {
      if (allSelected) {
        next.delete(p.key);
      } else {
        next.add(p.key);
      }
    }
    onChange(Array.from(next).sort());
  }

  return (
    <div className="space-y-4">
      {grouped.map(([moduleName, perms]) => {
        const activeCount = perms.filter((p) => selectedSet.has(p.key)).length;
        const allSelected = activeCount === perms.length && perms.length > 0;

        return (
          <div
            key={moduleName}
            className="rounded-xl border border-blue-100 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-50 bg-blue-50/40 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-2">
                <Shield className="size-4 text-blue-600" />
                <span className="text-xs font-semibold uppercase tracking-wide text-foreground">
                  {moduleName}
                </span>
                <Badge variant="outline" className="text-[11px]">
                  {activeCount} / {perms.length}
                </Badge>
              </div>
              {!readOnly && onChange ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs text-blue-600 hover:bg-blue-100/60 hover:text-blue-700"
                  onClick={() => toggleModule(perms)}
                >
                  <CheckSquare className="mr-1 size-3.5" />
                  {allSelected ? "Clear group" : "Select all"}
                </Button>
              ) : null}
            </div>

            <div className="grid gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {perms.map((perm) => {
                const checked = selectedSet.has(perm.key);
                return (
                  <label
                    key={perm.key}
                    className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                      checked
                        ? "border-blue-500 bg-blue-50/50 dark:border-blue-700 dark:bg-blue-950/30"
                        : "border-border bg-background"
                    } ${readOnly ? "cursor-default" : "cursor-pointer hover:border-blue-300"}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={readOnly}
                      onChange={() => togglePermission(perm.key)}
                      className="mt-0.5 size-4 rounded border-slate-300 accent-blue-600"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground">
                        {perm.label}
                      </p>
                      <p className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                        {perm.key}
                      </p>
                      {perm.description ? (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {perm.description}
                        </p>
                      ) : null}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
