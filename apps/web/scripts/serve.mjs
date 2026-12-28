import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import server from "../dist/server/server.js";

const clientDir = resolve(
  fileURLToPath(new URL("../dist/client", import.meta.url)),
);
const port = Number(process.env.PORT ?? "3001");

const CONTENT_TYPES = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function safePathOf(url) {
  let path;
  try {
    path = decodeURIComponent(new URL(url).pathname);
  } catch {
    return undefined;
  }
  return /(^|\/)\.\.(\/|$)|\0|\\/.test(path) ? undefined : path;
}

const http = serve(
  {
    port,
    overrideGlobalObjects: false,
    async fetch(request) {
      const path = safePathOf(request.url);
      if (path === undefined) return new Response(null, { status: 404 });
      if (request.method === "GET" && path === "/healthz") {
        return Response.json({ status: "ok" });
      }
      if (
        (request.method === "GET" || request.method === "HEAD") &&
        path !== "/"
      ) {
        const candidate = resolve(clientDir, `.${path}`);
        if (candidate.startsWith(clientDir + sep)) {
          try {
            if ((await stat(candidate)).isFile()) {
              const bytes = await readFile(candidate);
              const contentType =
                CONTENT_TYPES[extname(candidate)] ?? "application/octet-stream";
              return new Response(request.method === "HEAD" ? null : bytes, {
                headers: {
                  "content-type": contentType,
                  "x-content-type-options": "nosniff",
                  "cache-control": path.startsWith("/assets/")
                    ? "public, max-age=31536000, immutable"
                    : "no-cache",
                },
              });
            }
          } catch {
            // Missing files with a file extension return 404 rather than falling through to SSR HTML.
            if (extname(path) !== "") {
              return new Response(null, { status: 404 });
            }
          }
        }
      }
      return server.fetch(request);
    },
  },
  () => {
    console.log(JSON.stringify({ event: "web_listening", port }));
  },
);

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => {
    http.close((error) => process.exit(error ? 1 : 0));
  });
}
