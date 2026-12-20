"use client";

import { MediaLibrary } from "@/components/admin/media-library";

export default function TenantAdminMediaPage() {
  return <MediaLibrary endpoint="/v1/admin/media" />;
}
