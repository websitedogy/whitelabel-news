"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Image as ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { useAuth } from "@/lib/native-auth";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface MediaAsset {
  id: string;
  key: string;
  publicUrl: string;
  fileName: string;
  contentType: string;
  sizeBytes: number | string;
  altText: string;
  caption: string;
  createdAt: string;
}

interface UploadUrlResponse {
  key: string;
  uploadUrl: string;
}

export function MediaLibrary({
  endpoint,
  canUpload = true,
  canEdit = true,
  canDelete = true,
}: {
  endpoint: string;
  canUpload?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}) {
  const { getToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [drafts, setDrafts] = useState<
    Record<string, { altText: string; caption: string }>
  >({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [busyAssetId, setBusyAssetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const response = await apiFetch<
        MediaAsset[] | { items: MediaAsset[] }
      >(endpoint, { token });
      const items = Array.isArray(response) ? response : response.items;
      setAssets(items);
      setDrafts(
        Object.fromEntries(
          items.map((asset) => [
            asset.id,
            { altText: asset.altText, caption: asset.caption },
          ]),
        ),
      );
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load media assets.",
      );
    } finally {
      setLoading(false);
    }
  }, [endpoint, getToken]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  async function uploadFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setNotice(null);
    if (
      ![
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/avif",
        "video/mp4",
        "video/webm",
      ].includes(file.type)
    ) {
      setError("Choose a JPEG, PNG, WebP, AVIF, MP4, or WebM file.");
      return;
    }
    if (file.size === 0 || file.size > 100 * 1024 * 1024) {
      setError("Media files must be smaller than 100 MB.");
      return;
    }

    setUploading(true);
    try {
      const token = await getToken();
      const upload = await apiFetch<UploadUrlResponse>(
        `${endpoint}/upload-url`,
        {
          method: "POST",
          token,
          body: JSON.stringify({
            fileName: file.name,
            contentType: file.type,
            fileSize: file.size,
          }),
        },
      );
      const uploadResponse = await fetch(upload.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!uploadResponse.ok) {
        throw new Error(`Media upload failed (${uploadResponse.status}).`);
      }
      await apiFetch<MediaAsset>(endpoint, {
        method: "POST",
        token,
        body: JSON.stringify({
          key: upload.key,
          fileName: file.name,
          contentType: file.type,
          fileSize: file.size,
          altText: "",
          caption: "",
        }),
      });
      setNotice("Media uploaded to this tenant's library.");
      await loadAssets();
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Unable to upload media.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function saveMetadata(asset: MediaAsset) {
    const draft = drafts[asset.id];
    if (!draft) return;
    setBusyAssetId(asset.id);
    setError(null);
    try {
      const token = await getToken();
      await apiFetch(`${endpoint}/${asset.id}`, {
        method: "PATCH",
        token,
        body: JSON.stringify(draft),
      });
      setNotice("Media details saved.");
      await loadAssets();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save media details.",
      );
    } finally {
      setBusyAssetId(null);
    }
  }

  async function deleteAsset(asset: MediaAsset) {
    if (!window.confirm(`Delete "${asset.fileName}" from this tenant?`)) {
      return;
    }
    setBusyAssetId(asset.id);
    setError(null);
    try {
      const token = await getToken();
      await apiFetch(`${endpoint}/${asset.id}`, {
        method: "DELETE",
        token,
      });
      setAssets((current) => current.filter((item) => item.id !== asset.id));
      setNotice("Media deleted.");
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Unable to delete media.",
      );
    } finally {
      setBusyAssetId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Media Library</h1>
          <p className="text-sm text-muted-foreground">
            Tenant-scoped image and video storage.
          </p>
        </div>
        {canUpload ? (
        <Input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm"
          className="hidden"
          disabled={uploading}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            void uploadFile(file);
          }}
        />
        ) : null}
        {canUpload ? (
        <Button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          {uploading ? (
            <Loader2 className="mr-2 size-4 animate-spin" />
          ) : (
            <Upload className="mr-2 size-4" />
          )}
          {uploading ? "Uploading..." : "Upload media"}
        </Button>
        ) : null}
      </div>

      {error ? (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div role="status" className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Loading media...
        </div>
      ) : assets.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {assets.map((asset) => {
            const draft = drafts[asset.id] ?? {
              altText: asset.altText,
              caption: asset.caption,
            };
            const isVideo = asset.contentType.startsWith("video/");
            return (
              <article
                key={asset.id}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white"
              >
                <div className="flex aspect-video items-center justify-center bg-slate-100">
                  {isVideo ? (
                    <video
                      src={asset.publicUrl}
                      controls
                      className="max-h-full max-w-full"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={asset.publicUrl}
                      alt={asset.altText}
                      className="h-full w-full object-contain"
                    />
                  )}
                </div>
                <div className="space-y-3 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 break-all text-sm font-medium">
                      {asset.fileName}
                    </p>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {Math.ceil(Number(asset.sizeBytes) / 1024)} KB
                    </span>
                  </div>
                  <label className="block space-y-1 text-xs">
                    <span>Alt text</span>
                    <Input
                      value={draft.altText}
                      maxLength={300}
                      disabled={!canEdit}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [asset.id]: {
                            ...draft,
                            altText: event.target.value,
                          },
                        }))
                      }
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span>Caption</span>
                    <Input
                      value={draft.caption}
                      maxLength={1000}
                      disabled={!canEdit}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [asset.id]: {
                            ...draft,
                            caption: event.target.value,
                          },
                        }))
                      }
                    />
                  </label>
                  <div className="flex justify-between gap-2">
                    <a
                      href={asset.publicUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-blue-700 underline"
                    >
                      <ImageIcon className="size-3" />
                      Open
                    </a>
                    <div className="flex gap-2">
                      {canEdit ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyAssetId === asset.id}
                          onClick={() => void saveMetadata(asset)}
                        >
                          Save details
                        </Button>
                      ) : null}
                      {canDelete ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Delete ${asset.fileName}`}
                          disabled={busyAssetId === asset.id}
                          onClick={() => void deleteAsset(asset)}
                        >
                          {busyAssetId === asset.id ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Trash2 className="size-4" />
                          )}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-300 py-12 text-center text-sm text-muted-foreground">
          No media yet. Upload an image or video to get started.
        </div>
      )}
    </div>
  );
}
