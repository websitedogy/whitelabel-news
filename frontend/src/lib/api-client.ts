function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    return "/api";
  }
  return (
    process.env.BACKEND_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://127.0.0.1:4000/api"
  ).replace(/\/+$/, "");
}

export interface ApiRequestOptions extends RequestInit {
  token?: string | null;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { token, headers, ...init } = options;
  const requestHeaders = new Headers(headers);

  // Never trust or forward client-supplied tenant headers
  requestHeaders.delete("x-tenant-id");
  requestHeaders.delete("x-tenant-slug");
  requestHeaders.delete("x-tenant-host");

  if (!requestHeaders.has("Content-Type") && init.body) {
    requestHeaders.set("Content-Type", "application/json");
  }

  if (token) {
    requestHeaders.set("Authorization", `Bearer ${token}`);
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const response = await fetch(`${getApiBaseUrl()}${normalizedPath}`, {
    ...init,
    credentials: "include",
    headers: requestHeaders,
  });

  if (!response.ok) {
    let message = `API request failed (${response.status}): ${response.statusText}`;
    try {
      const errBody = (await response.json()) as {
        message?: string | string[];
      };
      if (Array.isArray(errBody?.message)) {
        message = errBody.message.join(", ");
      } else if (typeof errBody?.message === "string" && errBody.message) {
        message = errBody.message;
      }
    } catch {
      // Fall back to HTTP status text
    }
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
