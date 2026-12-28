import type {
  OperationDefinition,
  ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Browserbase REST API v1 (`https://api.browserbase.com`): a team's cloud headless browser
// infrastructure connected via `X-BB-API-Key`. Covers spawning, inspecting, debugging, and
// releasing Playwright/Puppeteer CDP sessions, reading CDP logs and recordings, managing
// persistent browser contexts (cookies/storage), and inspecting project usage. Excludes
// permanent context deletion and billing/API key management endpoints.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 403) return "provider_rejected";
  if (response.status === 429) return "rate_limited";
  return undefined;
};

const ID_PATH = {
  type: "object",
  required: ["id"],
  properties: { id: { type: "string", minLength: 1 } },
  additionalProperties: false,
} as const;

const operations: readonly OperationDefinition[] = [
  // ── Sessions ──────────────────────────────────────────────────────────
  {
    name: "list-sessions",
    meta: {
      group: "Sessions",
      summary: "List Browserbase cloud browser sessions in your project.",
      description:
        "Returns running and completed browser sessions, optionally filtered by `status` (`RUNNING`, `ERROR`, `TIMED_OUT`, `COMPLETED`) or search query `q`.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            status: {
              type: "string",
              enum: ["RUNNING", "ERROR", "TIMED_OUT", "COMPLETED"],
            },
            q: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1/sessions" },
    examples: [{ input: { query: { status: "RUNNING" } } }],
  },
  {
    name: "create-session",
    meta: {
      group: "Sessions",
      summary: "Spawn a new Browserbase cloud headless browser session.",
      description:
        "Creates a remote Chromium session for Playwright, Puppeteer, or CDP clients. Configure `projectId`, `region`, `proxies`, `keepAlive`, `timeout`, and `browserSettings` (including persistent `context`).",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["projectId"],
          properties: {
            projectId: { type: "string", minLength: 1 },
            extensionId: { type: "string" },
            keepAlive: { type: "boolean" },
            timeout: { type: "integer", minimum: 60, maximum: 21600 },
            region: {
              type: "string",
              enum: [
                "us-west-2",
                "us-east-1",
                "eu-central-1",
                "ap-southeast-1",
              ],
            },
            proxies: { type: ["boolean", "array"] },
            browserSettings: { type: "object" },
            userMetadata: { type: "object" },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/sessions" },
    examples: [
      {
        input: {
          body: {
            projectId: "proj_01example",
            region: "us-west-2",
            keepAlive: false,
          },
        },
      },
    ],
  },
  {
    name: "get-session",
    meta: {
      group: "Sessions",
      summary:
        "Get status, CDP connect URL, region, and metrics for a session.",
      description:
        "Fetches metadata for Browserbase session `id`, including `status`, `connectUrl`, `startedAt`, `endedAt`, and proxy bytes.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ID_PATH },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1/sessions/{id}" },
    examples: [{ input: { path: { id: "sess_01example" } } }],
  },
  {
    name: "update-session",
    meta: {
      group: "Sessions",
      summary: "Request release of a running Browserbase session.",
      description:
        'Updates session `id` (set `status: "REQUEST_RELEASE"` with `projectId` to cleanly terminate a keep-alive browser session).',
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: ID_PATH,
        body: {
          type: "object",
          required: ["projectId", "status"],
          properties: {
            projectId: { type: "string", minLength: 1 },
            status: { type: "string", enum: ["REQUEST_RELEASE"] },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/sessions/{id}" },
    examples: [
      {
        input: {
          path: { id: "sess_01example" },
          body: { projectId: "proj_01example", status: "REQUEST_RELEASE" },
        },
      },
    ],
  },
  {
    name: "get-session-debug",
    meta: {
      group: "Sessions",
      summary:
        "Retrieve live debugger and human-in-the-loop view URLs for a session.",
      description:
        "Returns `debuggerFullscreenUrl`, `debuggerUrl`, `wsUrl`, and open `pages` for live visual inspection of session `id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ID_PATH },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1/sessions/{id}/debug" },
    examples: [{ input: { path: { id: "sess_01example" } } }],
  },
  {
    name: "get-session-logs",
    meta: {
      group: "Sessions",
      summary:
        "Fetch Chrome DevTools Protocol (CDP) request and console logs for a session.",
      description:
        "Returns recorded CDP method/event logs for Browserbase session `id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ID_PATH },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1/sessions/{id}/logs" },
    examples: [{ input: { path: { id: "sess_01example" } } }],
  },
  {
    name: "get-session-recording",
    meta: {
      group: "Sessions",
      summary: "Retrieve rrweb DOM recording events for a completed session.",
      description:
        "Returns session replay events recorded during Browserbase session `id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ID_PATH },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1/sessions/{id}/recording" },
    examples: [{ input: { path: { id: "sess_01example" } } }],
  },

  // ── Contexts ──────────────────────────────────────────────────────────
  {
    name: "create-context",
    meta: {
      group: "Contexts",
      summary:
        "Create a persistent browser context to reuse cookies and login state.",
      description:
        "Allocates a Browserbase Context ID under `projectId` for preserving authentication cookies, localStorage, and IndexedDB across sessions.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["projectId"],
          properties: { projectId: { type: "string", minLength: 1 } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/contexts" },
    examples: [{ input: { body: { projectId: "proj_01example" } } }],
  },
  {
    name: "get-context",
    meta: {
      group: "Contexts",
      summary: "Inspect metadata for one persistent browser context.",
      description:
        "Returns `id`, `projectId`, `createdAt`, and `updatedAt` for Browserbase context `id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ID_PATH },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1/contexts/{id}" },
    examples: [{ input: { path: { id: "ctx_01example" } } }],
  },

  // ── Projects ──────────────────────────────────────────────────────────
  {
    name: "list-projects",
    meta: {
      group: "Projects",
      summary: "List Browserbase projects and concurrency limits.",
      description:
        "Returns project IDs, names, default timeouts, and concurrency caps for the connected Browserbase account.",
    },
    effect: "read",
    request: { method: "GET", path: "/v1/projects" },
    examples: [{ input: {} }],
  },
  {
    name: "get-project-usage",
    meta: {
      group: "Projects",
      summary: "Check browser minutes and proxy bandwidth usage for a project.",
      description:
        "Returns `browserMinutes` and `proxyBytes` consumed by project `id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ID_PATH },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1/projects/{id}/usage" },
    examples: [{ input: { path: { id: "proj_01example" } } }],
  },
];

export const browserbase: ProviderDefinition = {
  name: "browserbase",
  meta: {
    title: "Browserbase",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Browserbase cloud browsers: headless Playwright/CDP sessions, live debug URLs, CDP logs, replays and contexts.",
    homepage: "https://www.browserbase.com",
    documentation: "https://docs.browserbase.com/reference/api/overview",
    ask: [
      {
        say: "List all currently running Browserbase browser sessions.",
        operation: "list-sessions",
      },
      {
        say: "Spawn a new Browserbase headless browser session in us-west-2.",
        operation: "create-session",
      },
      {
        say: "Check browser minutes and proxy usage on our Browserbase project.",
        operation: "get-project-usage",
      },
    ],
    limits: [
      "Spawning sessions consumes your Browserbase plan's browser minutes and proxy bandwidth; always release `keepAlive: true` sessions via `update-session` when finished.",
      "Session `connectUrl` values authorize CDP control of the live browser; keep session outputs scoped to trusted team workflows.",
      "Permanent context deletion and account API key management endpoints are excluded.",
    ],
    keySource: {
      url: "https://www.browserbase.com/settings",
      steps: [
        "Sign in to Browserbase and open Settings → API Keys.",
        "Copy your `X-BB-API-Key` value (and note your Project ID via Settings or `list-projects`).",
        "Save `apiKey` in your Duang team vault.",
      ],
    },
  },
  hosts: ["https://api.browserbase.com"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "apiKey",
        label: "Browserbase API key",
        placeholder: "bb_live_...",
      },
    ],
    inject: [{ in: "header", name: "X-BB-API-Key", value: "{apiKey}" }],
  },
  failure,
  operations,
};
