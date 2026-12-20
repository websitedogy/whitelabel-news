import { NextResponse, type NextRequest } from "next/server";

function stripUntrustedTenantHeaders(headers: Headers): void {
  headers.delete("x-tenant-id");
  headers.delete("x-tenant-slug");
  headers.delete("x-tenant-host");
}

function forwardHostHeaderOnly(request: NextRequest): NextResponse {
  const requestHeaders = new Headers(request.headers);
  stripUntrustedTenantHeaders(requestHeaders);

  const host = request.headers.get("host")?.trim().toLowerCase();
  if (host) {
    requestHeaders.set("x-forwarded-host", host);
  }

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export default function middleware(request: NextRequest) {
  return forwardHostHeaderOnly(request);
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
