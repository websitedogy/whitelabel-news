"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Check,
  FolderTree,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ArticleCategory {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  parentName: string | null;
  grandparentName?: string | null;
  articleCount: number;
  childCount: number;
  regionLevel: "GENERAL" | "DISTRICT" | "MANDAL" | "VILLAGE";
}

const PANEL_CLASS = "border border-[#c3c4c7] bg-white shadow-sm";

export default function TenantAdminCategoriesPage() {
  const { getToken } = useAuth();
  const [categories, setCategories] = useState<ArticleCategory[]>([]);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [regionLevel, setRegionLevel] =
    useState<ArticleCategory["regionLevel"]>("GENERAL");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingParentId, setEditingParentId] = useState("");
  const [editingRegionLevel, setEditingRegionLevel] =
    useState<ArticleCategory["regionLevel"]>("GENERAL");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const rows = await apiFetch<ArticleCategory[]>("/v1/admin/categories", {
        token,
      });
      setCategories(rows);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load tenant categories.",
      );
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const parentCategories = categories.filter(
    (category) => category.regionLevel !== "VILLAGE",
  );

  async function createCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const categoryName = name.trim();
    if (!categoryName) {
      setError("Enter a category name.");
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      await apiFetch<ArticleCategory>("/v1/admin/categories", {
        method: "POST",
        token,
        body: JSON.stringify({
          name: categoryName,
          parentId: parentId || null,
          regionLevel,
        }),
      });
      setName("");
      setParentId("");
      setRegionLevel("GENERAL");
      setNotice(
        parentId
          ? "Subcategory created successfully."
          : "Category created successfully.",
      );
      await loadCategories();
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Unable to create the category.",
      );
    } finally {
      setSaving(false);
    }
  }

  function beginEdit(category: ArticleCategory) {
    setEditingId(category.id);
    setEditingName(category.name);
    setEditingParentId(category.parentId ?? "");
    setEditingRegionLevel(category.regionLevel);
    setError(null);
    setNotice(null);
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingId) return;
    const categoryName = editingName.trim();
    if (!categoryName) {
      setError("Enter a category name.");
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      await apiFetch<ArticleCategory>(`/v1/admin/categories/${editingId}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({
          name: categoryName,
          parentId: editingParentId || null,
          regionLevel: editingRegionLevel,
        }),
      });
      setEditingId(null);
      setNotice("Category updated successfully.");
      await loadCategories();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Unable to update the category.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function deleteCategory(category: ArticleCategory) {
    const descendants = category.childCount
      ? ` Its ${category.childCount} subcategories will also be deleted.`
      : "";
    const assignments = category.articleCount
      ? ` Category assignments will be removed from ${category.articleCount} post(s).`
      : "";
    if (
      !window.confirm(`Delete "${category.name}"?${descendants}${assignments}`)
    ) {
      return;
    }

    setDeletingId(category.id);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      await apiFetch(`/v1/admin/categories/${category.id}`, {
        method: "DELETE",
        token,
      });
      setNotice("Category deleted successfully.");
      await loadCategories();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Unable to delete the category.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  function renderCategory(category: ArticleCategory, depth = 0) {
    const isEditing = editingId === category.id;
    const availableParents = parentCategories.filter(
      (parent) => parent.id !== category.id,
    );

    return (
      <div key={category.id}>
        <div
          className="border-b border-slate-200 px-4 py-3 last:border-b-0"
          style={{ paddingLeft: `${16 + depth * 24}px` }}
        >
        {isEditing ? (
          <form
            onSubmit={(event) => void saveEdit(event)}
            className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(160px,0.7fr)_minmax(160px,0.7fr)_auto]"
          >
            <Input
              aria-label={`Edit ${category.name}`}
              value={editingName}
              onChange={(event) => setEditingName(event.target.value)}
              maxLength={80}
              required
              autoFocus
            />
            <select
              aria-label={`Parent category for ${category.name}`}
              value={editingParentId}
              onChange={(event) => setEditingParentId(event.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Main category (no parent)</option>
              {availableParents.map((parent) => (
                <option key={parent.id} value={parent.id}>
                  {parent.grandparentName
                    ? `${parent.grandparentName} › ${parent.parentName} › ${parent.name}`
                    : parent.parentName
                      ? `${parent.parentName} › ${parent.name}`
                      : parent.name}
                </option>
              ))}
            </select>
            <select
              aria-label={`Regional level for ${category.name}`}
              value={editingRegionLevel}
              onChange={(event) =>
                setEditingRegionLevel(
                  event.target.value as ArticleCategory["regionLevel"],
                )
              }
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="GENERAL">General</option>
              <option value="DISTRICT">District</option>
              <option value="MANDAL">Mandal</option>
              <option value="VILLAGE">Village</option>
            </select>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Check className="size-4" />
                )}
                Save
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => setEditingId(null)}
              >
                <X className="size-4" />
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {depth > 0 ? (
                  <span className="text-slate-400" aria-hidden="true">
                    ↳
                  </span>
                ) : (
                  <FolderTree className="size-4 shrink-0 text-[#2271b1]" />
                )}
                <span className="font-medium">{category.name}</span>
                <span className="text-xs text-slate-500">
                  {category.regionLevel.toLowerCase()}
                </span>
              </div>
              <p className="ml-6 mt-1 text-xs text-slate-500">
                {category.articleCount} post(s)
                {category.childCount ? ` · ${category.childCount} subcategories` : ""}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => beginEdit(category)}
              >
                <Pencil className="size-3.5" />
                Edit
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={deletingId === category.id}
                onClick={() => void deleteCategory(category)}
                className="text-red-700 hover:text-red-800"
              >
                {deletingId === category.id ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Trash2 className="size-3.5" />
                )}
                Delete
              </Button>
            </div>
          </div>
        )}
        </div>
        {categories
          .filter((child) => child.parentId === category.id)
          .map((child) => renderCategory(child, depth + 1))}
      </div>
    );
  }

  return (
    <div className="-m-4 min-h-screen bg-[#f0f0f1] p-4 text-[#1d2327] sm:-m-6 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-normal">Categories</h1>
          <p className="mt-1 text-sm text-slate-600">
            Organize your tenant’s published news into categories and
            subcategories.
          </p>
        </div>
        <span className="text-sm text-slate-500">
          {categories.filter((category) => !category.parentId).length} root
          categories · {categories.filter((category) => category.parentId).length}{" "}
          nested categories
        </span>
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-4 border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          className="mb-4 border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {notice}
        </div>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]">
        <section className={`${PANEL_CLASS} p-4`}>
          <h2 className="text-base font-semibold">Add a category</h2>
          <p className="mt-1 text-sm text-slate-600">
            Create general categories or a district → mandal → village region tree.
          </p>
          <form
            onSubmit={(event) => void createCategory(event)}
            className="mt-4 space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="new-category-name">Category name</Label>
              <Input
                id="new-category-name"
                aria-label="New category name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                placeholder="e.g. Education"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-category-parent">Parent category</Label>
              <select
                id="new-category-parent"
                aria-label="Parent category"
                value={parentId}
                onChange={(event) => {
                  setParentId(event.target.value);
                  const parent = categories.find(
                    (category) => category.id === event.target.value,
                  );
                  setRegionLevel(
                    parent?.regionLevel === "DISTRICT"
                      ? "MANDAL"
                      : parent?.regionLevel === "MANDAL"
                        ? "VILLAGE"
                        : "GENERAL",
                  );
                }}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">None — create a main category</option>
                {parentCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.grandparentName
                      ? `${category.grandparentName} › ${category.parentName} › ${category.name}`
                      : category.parentName
                        ? `${category.parentName} › ${category.name}`
                        : category.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-category-region">Regional level</Label>
              <select
                id="new-category-region"
                value={regionLevel}
                onChange={(event) =>
                  setRegionLevel(
                    event.target.value as ArticleCategory["regionLevel"],
                  )
                }
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="GENERAL">General category</option>
                <option value="DISTRICT">District</option>
                <option value="MANDAL">Mandal</option>
                <option value="VILLAGE">Village</option>
              </select>
            </div>
            <Button type="submit" disabled={saving} className="w-full">
              {saving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
              {parentId ? "Add subcategory" : "Add category"}
            </Button>
          </form>
        </section>

        <section className={PANEL_CLASS}>
          <div className="flex items-center justify-between border-b border-[#c3c4c7] px-4 py-3">
            <h2 className="text-base font-semibold">Your categories</h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={() => void loadCategories()}
            >
              Refresh
            </Button>
          </div>
          {loading ? (
            <div className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-500">
              <Loader2 className="size-4 animate-spin" />
              Loading categories...
            </div>
          ) : categories.length ? (
            categories
              .filter((category) => !category.parentId)
              .map((category) => (
              <div key={category.id}>
                {renderCategory(category)}
              </div>
            ))
          ) : (
            <p className="px-4 py-12 text-center text-sm text-slate-500">
              No categories yet. Add your first main category or subcategory.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
