import {
  Client,
  type ElicitRequestURLParams,
  type ElicitResult,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import type { Harness } from "./harness";

const ORIGIN = "http://localhost:3000";

/**
 * A request to the server as an MCP client makes it: the client is the SDK's own, which speaks
 * to the server over HTTP as any host of MCP does, and what it sends goes to the harness.
 */
function viaHarness(h: Harness) {
  return async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const headers = Object.fromEntries(request.headers);
    const { authorization, "content-type": contentType, ...rest } = headers;
    const body =
      request.method === "GET" || request.method === "HEAD"
        ? undefined
        : await request.text();
    return h.request(request.method, url.pathname + url.search, undefined, {
      origin: null,
      ...(body === undefined ? {} : { raw: body }),
      ...(contentType === undefined ? {} : { contentType }),
      ...(authorization === undefined ? {} : { authorization }),
      headers: rest,
    });
  };
}

/**
 * An MCP client connected to the server over HTTP. Given `openLink`, it speaks the 2026 revision
 * and opens a link for a person when it is asked to, as `openLink` says the person answered;
 * without it, it speaks the 2025 revision and can open nothing.
 */
export async function connectMcp(
  h: Harness,
  key: string,
  openLink?: (params: ElicitRequestURLParams) => Promise<ElicitResult>,
): Promise<Client> {
  const client = new Client(
    { name: "test-client", version: "1.0.0" },
    openLink === undefined
      ? {}
      : {
          capabilities: { elicitation: { url: {} } },
          versionNegotiation: { mode: { pin: "2026-07-28" } },
        },
  );
  if (openLink !== undefined)
    client.setRequestHandler("elicitation/create", async (request) => {
      if (request.params.mode !== "url")
        throw new Error("Only a link is opened");
      return openLink(request.params);
    });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), {
      fetch: viaHarness(h),
      requestInit: { headers: { authorization: `Bearer ${key}` } },
    }),
  );
  return client;
}
