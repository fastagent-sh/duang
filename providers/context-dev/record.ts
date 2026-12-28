// Records real Context.dev responses as fixtures, for the replay check in packages/server/test.
//
//   CONTEXT_DEV_API_KEY=... bun providers/context-dev/record.ts
//
// New accounts receive 1,000 free monthly credits (these 8 real calls take ~27 credits total).
// The key is read from the environment, is never written anywhere, and the run refuses to write a
// fixture that contains it. `key_metadata.credits_remaining` is omitted from recorded fixtures so
// account balances are never committed, while `key_metadata.credits_consumed` is kept for replay.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.context.dev/v1";
const KEPT_ENTRIES = 3;
const INVALID = "ctx_invalid_0000000000";
const real = process.env.CONTEXT_DEV_API_KEY;

interface Recording {
  readonly name: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly query?: Record<string, string | number>;
  readonly body?: Record<string, unknown>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "scrape-web-invalid-key",
    method: "POST",
    path: "/web/scrape",
    body: { url: "https://example.com", formats: { markdown: true } },
    key: "invalid",
  },
  {
    name: "scrape-web",
    method: "POST",
    path: "/web/scrape",
    body: { url: "https://example.com", formats: { markdown: true } },
    key: "real",
  },
  {
    name: "search-web",
    method: "POST",
    path: "/web/search",
    body: { query: "EU AI Act 2026", numResults: 3 },
    key: "real",
  },
  {
    name: "map-urls",
    method: "GET",
    path: "/web/urls",
    query: { domain: "stripe.com", maxLinks: 5 },
    key: "real",
  },
  {
    name: "search-brands",
    method: "GET",
    path: "/brand/search",
    query: { query: "stripe" },
    key: "real",
  },
  {
    name: "retrieve-brand",
    method: "POST",
    path: "/brand/retrieve",
    body: { type: "by_domain", domain: "stripe.com" },
    key: "real",
  },
  {
    name: "search-news",
    method: "POST",
    path: "/news/search",
    body: {
      searchBy: { type: "natural_language", query: "EU AI Act" },
      limit: 3,
    },
    key: "real",
  },
  {
    name: "search-companies",
    method: "POST",
    path: "/company/search",
    body: { query: "Stripe payment infrastructure", mode: "fast" },
    key: "real",
  },
  {
    name: "search-people",
    method: "POST",
    path: "/people/search",
    body: { query: "engineering leaders at Notion", mode: "fast" },
    key: "real",
  },
];

/** Every list cut to its first entries, long text trimmed, and account balance dropped. */
function sanitize(value: unknown, key?: string): unknown {
  if (Array.isArray(value))
    return value.slice(0, KEPT_ENTRIES).map((entry) => sanitize(entry));
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value)
      .filter(
        ([name]) => !(key === "key_metadata" && name === "credits_remaining"),
      )
      .map(([name, entry]) => [name, sanitize(entry, name)]);
    return Object.fromEntries(entries);
  }
  if (typeof value === "string" && value.length > 1000)
    return `${value.slice(0, 1000)}...`;
  return value;
}

async function record(recording: Recording, secret: string) {
  const qs =
    recording.query !== undefined
      ? `?${new URLSearchParams(
          Object.entries(recording.query).map(([k, v]) => [k, String(v)]),
        )}`
      : "";
  const url = `${ORIGIN}${recording.path}${qs}`;
  const response = await fetch(url, {
    method: recording.method,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${secret}`,
      ...(recording.body !== undefined
        ? { "content-type": "application/json" }
        : {}),
    },
    ...(recording.body !== undefined
      ? { body: JSON.stringify(recording.body) }
      : {}),
    redirect: "manual",
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  const keptHeaders: Record<string, string> = {
    "content-type": response.headers.get("content-type") ?? "",
  };
  const creditsHeader = response.headers.get("x-credits-used");
  if (creditsHeader !== null) keptHeaders["x-credits-used"] = creditsHeader;
  return {
    operation: `${recording.method} api.context.dev/v1${recording.path}`,
    recorded_at: new Date().toISOString(),
    input:
      recording.query !== undefined
        ? { query: recording.query }
        : { body: recording.body },
    request: {
      method: recording.method,
      url,
      ...(recording.body !== undefined ? { body: recording.body } : {}),
    },
    response: {
      status: response.status,
      headers: keptHeaders,
      body: sanitize(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, CONTEXT_DEV_API_KEY is not set`);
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
      `${recording.name}: Context.dev answered ${fixture.response.status}; nothing was written.`,
      JSON.stringify(fixture.response.body),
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
  const consumed =
    typeof fixture.response.body === "object" && fixture.response.body !== null
      ? (
          fixture.response.body as {
            key_metadata?: { credits_consumed?: number };
          }
        ).key_metadata?.credits_consumed
      : undefined;
  console.log(
    `${name}: status ${fixture.response.status}, credits_consumed=${consumed ?? "none"}, x-credits-used=${fixture.response.headers["x-credits-used"] ?? "none"}`,
  );
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
