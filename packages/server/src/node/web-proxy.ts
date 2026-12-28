// What the server answers itself: a request to one of these never goes to the web SSR app.
const SERVER_PATHS = ["/api", "/v1", "/mcp", "/.well-known", "/healthz"];

const HOP_BY_HOP_HEADERS = [
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
] as const;

/** Whether the request is the server's to answer, and not a person asking for a web page. */
export function isServerPath(path: string): boolean {
  return SERVER_PATHS.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/**
 * Proxies non-server requests (SSR pages, client assets, server functions) to a separate web
 * process at `webOrigin` while keeping API, auth, and MCP traffic handled directly by the host.
 */
export function webProxy(
  webOrigin: string,
  options?: { readonly fetch?: typeof fetch },
): (request: Request) => Promise<Response | undefined> {
  const upstreamBase = new URL(webOrigin);
  const dispatch = options?.fetch ?? fetch;

  return async (request) => {
    const incoming = new URL(request.url);
    if (isServerPath(incoming.pathname)) return undefined;

    const target = new URL(
      `${incoming.pathname}${incoming.search}`,
      upstreamBase,
    );
    const headers = new Headers(request.headers);
    for (const header of HOP_BY_HOP_HEADERS) headers.delete(header);
    headers.set("host", upstreamBase.host);
    if (!headers.has("x-forwarded-host")) {
      headers.set("x-forwarded-host", incoming.host);
    }
    if (!headers.has("x-forwarded-proto")) {
      headers.set("x-forwarded-proto", incoming.protocol.replace(/:$/, ""));
    }

    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    try {
      const response = await dispatch(target, {
        method: request.method,
        headers,
        redirect: "manual",
        ...(hasBody && {
          body: request.body,
          duplex: "half",
        }),
      } as RequestInit);

      const responseHeaders = new Headers(response.headers);
      for (const header of HOP_BY_HOP_HEADERS) responseHeaders.delete(header);
      return new Response(request.method === "HEAD" ? null : response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    } catch {
      return Response.json({ error: "web_unavailable" }, { status: 502 });
    }
  };
}
