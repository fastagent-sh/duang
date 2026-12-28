// Records real Tavily responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/tavily/record.ts
//   TAVILY_API_KEY=... bun providers/tavily/record.ts
//
// Without a key the run records what Tavily answers to a key it never issued (HTTP 401) and to
// keyless use (`X-Tavily-Access-Mode: keyless`, free, for search and extract), which is a success
// until its daily limit is reached and HTTP 429 after it. Each is recorded only when it is what it
// is named for. With a key the run also records map and crawl, which keyless use does not have. The key is read from the environment, is never written
// anywhere, and the run refuses to write a fixture that contains it. Request headers are not
// recorded, and of the response headers only the content type is. Long lists in a response are cut
// to their first few entries (the fixture says how long each was), and each page's text is cut to
// a few hundred characters, which keeps the shape and drops the bulk.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const BASE = "https://api.tavily.com";
const KEPT_ENTRIES = 3;
const KEPT_TEXT = 400;
const INVALID = "invalid-key-that-tavily-never-issued-0000";

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly path: string;
  readonly input: Record<string, unknown>;
  readonly key: "real" | "invalid" | "keyless";
  /** For keyless use, the status that makes the recording what it says it is. */
  readonly expect?: number;
  /** How many entries of a list are kept, where a count of them is what the recording is for. */
  readonly keep?: number;
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what Tavily accepted is caught.
const FIVE_PAGES = [
  "https://example.com",
  "https://www.iana.org/help/example-domains",
  "https://www.iana.org/domains/reserved",
  "https://en.wikipedia.org/wiki/Example.com",
  "https://www.rfc-editor.org/rfc/rfc2606",
];

const RECORDINGS: readonly Recording[] = [
  {
    name: "search-invalid-key",
    operation: "search",
    path: "/search",
    input: { query: "latest AI news", max_results: 3 },
    key: "invalid",
  },
  {
    name: "extract-invalid-key",
    operation: "extract",
    path: "/extract",
    input: { urls: ["https://example.com"] },
    key: "invalid",
  },
  {
    // What Tavily answers to keyless use past its daily limit. Only recorded when that is the
    // answer: the same request is a success before the limit.
    name: "search-keyless-daily-limit",
    operation: "search",
    path: "/search",
    input: { query: "latest AI news", max_results: 3 },
    key: "keyless",
    expect: 429,
  },
  {
    name: "search",
    operation: "search",
    path: "/search",
    input: { query: "latest AI news", max_results: 3 },
    key: "keyless",
    expect: 200,
  },
  {
    name: "search-answer",
    operation: "search",
    path: "/search",
    input: {
      query: "solid-state battery breakthroughs",
      topic: "news",
      time_range: "week",
      max_results: 3,
      include_answer: true,
    },
    key: "keyless",
    expect: 200,
  },
  {
    name: "extract",
    operation: "extract",
    path: "/extract",
    input: { urls: ["https://example.com"] },
    key: "keyless",
    expect: 200,
  },
  {
    name: "extract-failed",
    operation: "extract",
    path: "/extract",
    // An address nothing answers at, so that the page cannot be read.
    input: { urls: ["https://this-domain-has-no-pages-0000.invalid/"] },
    key: "keyless",
    expect: 200,
  },
  // With a key, each asked to say what it took (`include_usage`), so the recording has the number
  // that what a call is metered at is compared with. The lists of a map and an extraction are kept
  // whole, because their length is what they are charged by.
  {
    name: "search-credits",
    operation: "search",
    path: "/search",
    input: { query: "latest AI news", max_results: 3, include_usage: true },
    key: "real",
  },
  {
    name: "search-advanced-credits",
    operation: "search",
    path: "/search",
    input: {
      query: "latest AI news",
      search_depth: "advanced",
      max_results: 3,
      include_usage: true,
    },
    key: "real",
  },
  {
    name: "extract-five-credits",
    operation: "extract",
    path: "/extract",
    input: { urls: FIVE_PAGES, include_usage: true },
    key: "real",
    keep: 5,
  },
  {
    name: "extract-five-advanced-credits",
    operation: "extract",
    path: "/extract",
    input: { urls: FIVE_PAGES, extract_depth: "advanced", include_usage: true },
    key: "real",
    keep: 5,
  },
  {
    name: "map",
    operation: "map",
    path: "/map",
    input: { url: "https://docs.tavily.com", limit: 30, include_usage: true },
    key: "real",
    keep: 30,
  },
  {
    // One page of a map with instructions is a fifth of a credit, and Tavily said none.
    name: "map-instructions",
    operation: "map",
    path: "/map",
    input: {
      url: "https://docs.tavily.com",
      limit: 10,
      instructions: "find pricing pages",
      include_usage: true,
    },
    key: "real",
    keep: 10,
  },
  {
    name: "crawl",
    operation: "crawl",
    path: "/crawl",
    input: { url: "https://docs.tavily.com", limit: 5, include_usage: true },
    key: "real",
    keep: 5,
  },
];

const real = process.env.TAVILY_API_KEY;

function cut(value: unknown, keep = KEPT_ENTRIES): unknown {
  if (Array.isArray(value))
    return value.slice(0, keep).map((inner) => cut(inner, keep));
  if (typeof value === "string" && value.length > KEPT_TEXT)
    return `${value.slice(0, KEPT_TEXT)}…`;
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([name, inner]) => [name, cut(inner, keep)]),
    );
  return value;
}

async function record(recording: Recording) {
  const response = await fetch(`${BASE}${recording.path}`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      ...(recording.key === "keyless"
        ? { "x-tavily-access-mode": "keyless" }
        : {
            authorization: `Bearer ${recording.key === "real" ? (real as string) : INVALID}`,
          }),
    },
    body: JSON.stringify(recording.input),
    redirect: "manual",
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  const entries: [string, unknown][] =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? Object.entries(body)
      : [];
  const lengths = Object.fromEntries(
    entries.flatMap(([name, value]) =>
      Array.isArray(value) && value.length > (recording.keep ?? KEPT_ENTRIES)
        ? [[name, value.length]]
        : [],
    ),
  );
  return {
    operation: `POST api.tavily.com${recording.path}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: { body: recording.input },
    request: {
      method: "POST",
      url: `${BASE}${recording.path}`,
      body: recording.input,
    },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut(body, recording.keep),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, TAVILY_API_KEY is not set`);
    continue;
  }
  const fixture = await record(recording);
  if (
    recording.key === "keyless" &&
    fixture.response.status !== recording.expect
  ) {
    console.log(
      `${recording.name}: skipped, Tavily answered ${fixture.response.status} and not ${recording.expect}`,
    );
    continue;
  }
  if (recording.key === "real" && fixture.response.status >= 400) {
    console.error(
      `Tavily answered ${fixture.response.status} to ${recording.name}; nothing was written.`,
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
  const body = fixture.response.body;
  const keys =
    typeof body === "object" && body !== null
      ? Object.keys(body).join(", ")
      : "";
  console.log(`${name}: status ${fixture.response.status}; ${keys}`);
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
