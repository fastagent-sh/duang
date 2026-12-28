import { paraglideMiddleware } from "@duang-ai/console/i18n/server";
import handler from "@tanstack/react-start/server-entry";

const configuredApiOrigin =
  typeof import.meta.env.VITE_API_ORIGIN === "string" &&
  import.meta.env.VITE_API_ORIGIN !== ""
    ? new URL(import.meta.env.VITE_API_ORIGIN).origin
    : undefined;

// Inline script allowance is required for TanStack Start SSR hydration scripts and the pre-paint
// theme bootstrap. Styles may be set inline by floating menus and dialogs.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://lh3.googleusercontent.com https://avatars.githubusercontent.com",
  configuredApiOrigin === undefined
    ? "connect-src 'self'"
    : `connect-src 'self' ${configuredApiOrigin}`,
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "same-origin");
  const contentType = headers.get("content-type") ?? "";
  if (contentType.includes("text/html")) {
    headers.set("content-security-policy", CONTENT_SECURITY_POLICY);
    headers.set("x-frame-options", "DENY");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request): Promise<Response> {
    const response = await paraglideMiddleware(request, () =>
      handler.fetch(request),
    );
    return withSecurityHeaders(response);
  },
};
