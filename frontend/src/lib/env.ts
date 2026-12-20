export function sanitizeRedirectPath(
  redirectUrl: string | null,
  fallback = "/dashboard",
): string {
  if (!redirectUrl) {
    return fallback;
  }

  // Allow only relative same-origin paths (prevent open redirects)
  if (!redirectUrl.startsWith("/") || redirectUrl.startsWith("//")) {
    return fallback;
  }

  return redirectUrl;
}
