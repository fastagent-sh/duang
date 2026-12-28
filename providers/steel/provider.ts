import type {
  OperationDefinition,
  ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Steel Cloud Browser API v1 (`https://api.steel.dev`): a team's Steel headless browser account
// connected via `steel-api-key`. Covers cloud browser sessions (create, list, inspect, context,
// events, release) and stateless quick actions (JS-rendered web scrape to Markdown/HTML, full-page
// screenshot, and PDF rendering). Excludes credential/API key management endpoints.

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
  // ── Quick Actions ─────────────────────────────────────────────────────
  {
    name: "scrape",
    meta: {
      group: "Quick Actions",
      summary:
        "Render a JavaScript-heavy web page in Steel and extract Markdown, HTML, links, or metadata.",
      description:
        "Loads `url` in a managed headless Chromium browser (optionally behind residential proxy or after a `delay` in ms) and returns requested `format` outputs (`html`, `readability`, `cleaned_html`, `markdown`).",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["url"],
          properties: {
            url: { type: "string", minLength: 4 },
            format: {
              type: "array",
              items: {
                type: "string",
                enum: ["html", "readability", "cleaned_html", "markdown"],
              },
            },
            screenshot: { type: "boolean" },
            pdf: { type: "boolean" },
            useProxy: { type: "boolean" },
            delay: { type: "integer", minimum: 0, maximum: 30000 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/scrape" },
    examples: [
      {
        input: {
          body: {
            url: "https://example.com",
            format: ["markdown"],
          },
        },
      },
    ],
  },
  {
    name: "screenshot",
    meta: {
      group: "Quick Actions",
      summary: "Capture a visual screenshot of any web page using Steel.",
      description:
        "Renders `url` in a cloud browser and returns a hosted screenshot URL (supports `fullPage`, `delay`, and `useProxy`).",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["url"],
          properties: {
            url: { type: "string", minLength: 4 },
            fullPage: { type: "boolean" },
            useProxy: { type: "boolean" },
            delay: { type: "integer", minimum: 0, maximum: 30000 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/screenshot" },
    examples: [
      { input: { body: { url: "https://example.com", fullPage: true } } },
    ],
  },
  {
    name: "pdf",
    meta: {
      group: "Quick Actions",
      summary: "Render a web page into a hosted PDF document using Steel.",
      description:
        "Loads `url` in Steel and returns a hosted PDF URL after optional `delay` and proxy routing.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["url"],
          properties: {
            url: { type: "string", minLength: 4 },
            useProxy: { type: "boolean" },
            delay: { type: "integer", minimum: 0, maximum: 30000 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/pdf" },
    examples: [{ input: { body: { url: "https://example.com" } } }],
  },

  // ── Sessions ──────────────────────────────────────────────────────────
  {
    name: "list-sessions",
    meta: {
      group: "Sessions",
      summary: "List active and past Steel cloud browser sessions.",
      description:
        "Returns session IDs, statuses, viewer URLs, proxy usage, and duration metrics.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["live", "released", "failed"] },
            limit: { type: "integer", minimum: 1, maximum: 100 },
            cursorId: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1/sessions" },
    examples: [{ input: { query: { status: "live", limit: 20 } } }],
  },
  {
    name: "create-session",
    meta: {
      group: "Sessions",
      summary:
        "Spawn a new Steel cloud browser session for CDP/Playwright control.",
      description:
        "Creates an isolated cloud browser session with optional proxy, ad blocking, CAPTCHA solver, custom dimensions, and preloaded `sessionContext` cookies/localStorage.",
    },
    effect: "write",
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            useProxy: { type: "boolean" },
            solveCaptcha: { type: "boolean" },
            blockAds: { type: "boolean" },
            timeout: { type: "integer", minimum: 1000, maximum: 86400000 },
            userAgent: { type: "string" },
            dimensions: {
              type: "object",
              properties: {
                width: { type: "integer" },
                height: { type: "integer" },
              },
            },
            sessionContext: { type: "object" },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/sessions" },
    examples: [{ input: { body: { blockAds: true, timeout: 300000 } } }],
  },
  {
    name: "get-session",
    meta: {
      group: "Sessions",
      summary:
        "Get details, WebSocket CDP URL, and viewer URL for one Steel session.",
      description:
        "Retrieves live metadata and usage statistics for Steel session `id`.",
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
    name: "get-session-context",
    meta: {
      group: "Sessions",
      summary: "Read cookies and storage state from a Steel browser session.",
      description:
        "Exports session cookies and localStorage for reuse in future Steel sessions via `create-session`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ID_PATH },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1/sessions/{id}/context" },
    examples: [{ input: { path: { id: "sess_01example" } } }],
  },
  {
    name: "get-session-events",
    meta: {
      group: "Sessions",
      summary: "Fetch recorded RRWeb replay events for a Steel session.",
      description: "Returns DOM replay events captured during session `id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ID_PATH },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/v1/sessions/{id}/events" },
    examples: [{ input: { path: { id: "sess_01example" } } }],
  },
  {
    name: "release-session",
    meta: {
      group: "Sessions",
      summary: "Release and terminate a running Steel browser session.",
      description:
        "Closes Steel browser session `id` and stops session time billing.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ID_PATH },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/sessions/{id}/release" },
    examples: [{ input: { path: { id: "sess_01example" } } }],
  },
];

export const steel: ProviderDefinition = {
  name: "steel",
  meta: {
    title: "Steel",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Steel cloud browser API: JS-rendered scrape, screenshot and PDF actions plus managed Playwright/CDP sessions.",
    homepage: "https://steel.dev",
    documentation: "https://docs.steel.dev/api-reference",
    ask: [
      {
        say: "Scrape a JS-rendered page as Markdown using Steel.",
        operation: "scrape",
      },
      {
        say: "Take a full-page screenshot of https://example.com via Steel.",
        operation: "screenshot",
      },
      {
        say: "Spawn a new Steel cloud browser session with ad blocking enabled.",
        operation: "create-session",
      },
    ],
    limits: [
      "Running sessions and quick actions consume credits on your Steel plan; release sessions via `release-session` when automation finishes.",
      "`get-session-context` returns browser cookies and localStorage from the session; treat exported context as sensitive.",
      "Account API key management and billing endpoints are excluded.",
    ],
    keySource: {
      url: "https://app.steel.dev/settings/api-keys",
      steps: [
        "Sign in to Steel Cloud and open Settings → API Keys.",
        "Create or copy your Steel API key (`ste-...`).",
        "Save `apiKey` in your Duang team vault.",
      ],
    },
  },
  hosts: ["https://api.steel.dev"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      { name: "apiKey", label: "Steel API key", placeholder: "ste-..." },
    ],
    inject: [{ in: "header", name: "steel-api-key", value: "{apiKey}" }],
  },
  failure,
  operations,
};
