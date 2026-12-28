// Records real Parallel API responses as fixtures, for the replay check in packages/server/test.
//
//   PARALLEL_API_KEY=... bun providers/parallel/record.ts
//
// Parallel bills pay-as-you-go (these 8 real calls cost roughly $0.017 total). The key is read
// from the environment, is never written anywhere, and the run refuses to write a fixture that
// contains it. Only `content-type` is kept from response headers.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.parallel.ai";
const KEPT_ENTRIES = 3;
const INVALID = "parallel_invalid_0000000000";
const real = process.env.PARALLEL_API_KEY;

interface Recording {
  readonly name: string;
  readonly path: string;
  readonly body: Record<string, unknown>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "search-web-invalid-key",
    path: "/v1/search",
    body: {
      objective: "Latest developments in solid-state batteries",
      search_queries: ["solid state batteries 2026"],
      mode: "fast",
    },
    key: "invalid",
  },
  {
    name: "search-web-fast",
    path: "/v1/search",
    body: {
      objective: "Latest developments in solid-state batteries",
      search_queries: ["solid state batteries 2026"],
      mode: "fast",
      advanced_settings: { max_results: 3 },
    },
    key: "real",
  },
  {
    name: "search-web-advanced",
    path: "/v1/search",
    body: {
      objective: "EU AI Act enforcement timeline",
      search_queries: ["EU AI Act enforcement timeline"],
      mode: "advanced",
      advanced_settings: { max_results: 3 },
    },
    key: "real",
  },
  {
    name: "search-web-extra",
    path: "/v1/search",
    body: {
      objective: "Open source TypeScript web frameworks",
      search_queries: ["typescript web frameworks", "bun runtime frameworks"],
      mode: "fast",
      advanced_settings: { max_results: 12 },
    },
    key: "real",
  },
  {
    name: "extract-pages",
    path: "/v1/extract",
    body: {
      urls: ["https://example.com"],
      advanced_settings: { full_content: true },
    },
    key: "real",
  },
  {
    name: "search-images",
    path: "/v1/images/search",
    body: {
      search_queries: ["Mount Fuji sunrise"],
      mode: "fast",
      advanced_settings: { max_results: 3 },
    },
    key: "real",
  },
  {
    name: "search-places",
    path: "/v1/places/search",
    body: {
      query: "coffee shops",
      location: "Shibuya, Tokyo",
      mode: "fast",
    },
    key: "real",
  },
  {
    name: "make-grounded-decision",
    path: "/v1/decisions",
    body: {
      state: { company: "Stripe", website: "https://stripe.com" },
      questions: {
        is_public: {
          type: "noul",
          instructions: "Stripe is a publicly traded company.",
        },
      },
    },
    key: "real",
  },
  {
    name: "search-entities",
    path: "/v1beta/findall/entity-search",
    body: {
      entity_type: "companies",
      objective: "AI infrastructure startups in San Francisco",
      match_limit: 5,
    },
    key: "real",
  },
];

/** Every list cut to its first entries, at any depth, and long text trimmed. */
function cut(value: unknown, key?: string): unknown {
  if (Array.isArray(value)) {
    // Keep the full usage array so every billed SKU line stays visible in fixtures.
    const items = key === "usage" ? value : value.slice(0, KEPT_ENTRIES);
    return items.map((entry) => cut(entry));
  }
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [name, cut(entry, name)]),
    );
  if (typeof value === "string" && value.length > 1000)
    return `${value.slice(0, 1000)}...`;
  return value;
}

async function record(recording: Recording, secret: string) {
  const url = `${ORIGIN}${recording.path}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "x-api-key": secret,
    },
    body: JSON.stringify(recording.body),
    redirect: "manual",
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return {
    operation: `POST api.parallel.ai${recording.path}`,
    recorded_at: new Date().toISOString(),
    input: { body: recording.body },
    request: {
      method: "POST",
      url,
      body: recording.body,
    },
    response: {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") ?? "",
      },
      body: cut(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, PARALLEL_API_KEY is not set`);
    continue;
  }
  const fixture = await record(
    recording,
    recording.key === "real" ? (real as string) : INVALID,
  );
  const expectedError = recording.key === "invalid";
  if (
    fixture.response.status >= 500 ||
    (!expectedError && fixture.response.status !== 200)
  ) {
    console.error(
      `${recording.name}: Parallel answered ${fixture.response.status}; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

const files = [...fixtures].map(
  ([name, fixture]) => [name, `${JSON.stringify(fixture, null, 2)}\n`] as const,
);
for (const secret of [real, INVALID])
  if (
    secret !== undefined &&
    files.some(([, content]) => content.includes(secret))
  ) {
    console.error("A key appears in a response; nothing was written.");
    process.exit(1);
  }

const directory = new URL("./fixtures/", import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [name, content] of files)
  writeFileSync(new URL(`${name}.json`, directory), content);

for (const [name, fixture] of fixtures) {
  const usage =
    typeof fixture.response.body === "object" && fixture.response.body !== null
      ? (fixture.response.body as { usage?: unknown }).usage
      : undefined;
  console.log(
    `${name}: status ${fixture.response.status}, usage=${JSON.stringify(usage ?? null)}`,
  );
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
