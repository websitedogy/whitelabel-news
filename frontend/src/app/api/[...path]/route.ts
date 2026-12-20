import http from "node:http";
import https from "node:https";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BLOCKED_TENANT_HEADERS = new Set([
  "x-tenant-id",
  "x-tenant-slug",
  "x-tenant-host",
  "x-forwarded-host",
  "connection",
  "content-length",
]);

function resolveBackendBaseUrl(): URL {
  const raw =
    process.env.BACKEND_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://127.0.0.1:4000/api";
  return new URL(raw.replace(/\/+$/, ""));
}

async function proxyRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await context.params;
  const backendBase = resolveBackendBaseUrl();
  const basePath = backendBase.pathname.replace(/\/+$/, "");
  const suffixPath = path.map((segment) => encodeURIComponent(segment)).join("/");
  const targetUrl = new URL(
    `${basePath}/${suffixPath}${request.nextUrl.search}`,
    backendBase.origin,
  );

  const forwardHeaders: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (BLOCKED_TENANT_HEADERS.has(lower)) {
      return;
    }
    forwardHeaders[key] = value;
  });

  const bodyBuffer =
    request.method === "GET" || request.method === "HEAD"
      ? undefined
      : Buffer.from(await request.arrayBuffer());

  if (bodyBuffer) {
    forwardHeaders["content-length"] = String(bodyBuffer.byteLength);
  }

  const transport = targetUrl.protocol === "https:" ? https : http;

  return new Promise<Response>((resolve, reject) => {
    const proxyReq = transport.request(
      targetUrl,
      {
        method: request.method,
        headers: forwardHeaders,
      },
      (proxyRes) => {
        const chunks: Buffer[] = [];
        proxyRes.on("data", (chunk: Buffer) => chunks.push(chunk));
        proxyRes.on("end", () => {
          const responseHeaders = new Headers();
          for (const [key, value] of Object.entries(proxyRes.headers)) {
            if (value === undefined) continue;
            if (Array.isArray(value)) {
              for (const item of value) {
                responseHeaders.append(key, item);
              }
            } else {
              responseHeaders.set(key, value);
            }
          }
          const status = proxyRes.statusCode ?? 502;
          const body =
            status === 204 || status === 304 ? null : Buffer.concat(chunks);
          resolve(
            new Response(body, {
              status,
              statusText: proxyRes.statusMessage,
              headers: responseHeaders,
            }),
          );
        });
      },
    );

    proxyReq.on("error", reject);
    if (bodyBuffer && bodyBuffer.byteLength > 0) {
      proxyReq.write(bodyBuffer);
    }
    proxyReq.end();
  });
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
export const HEAD = proxyRequest;
export const OPTIONS = proxyRequest;
