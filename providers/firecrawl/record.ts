// Records real Firecrawl responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/firecrawl/record.ts
//   FIRECRAWL_API_KEY=... bun providers/firecrawl/record.ts
//
// Without a key the run records what Firecrawl answers to a key it never issued (HTTP 401), which
// costs nothing. With a key it also records the successes and a search that finds nothing, which
// costs a few credits of Firecrawl's free allowance. The key is read from the environment, is never
// written anywhere, and the run refuses to write a fixture that contains it. Request headers are
// not recorded, and of the response headers only the content type is. Long lists in a response are
// cut to their first few entries (the fixture says how long each was), and each page's text is cut
// to a few hundred characters, which keeps the shape and drops the bulk.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const BASE = "https://api.firecrawl.dev";
const KEPT_ENTRIES = 3;
const KEPT_TEXT = 400;
const INVALID = "invalid-key-that-firecrawl-never-issued-0000";

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly path: string;
  readonly input: Record<string, unknown>;
  readonly key: "real" | "invalid";
  /** `GET` for a read of something that has an id; the rest are `POST`. */
  readonly method?: "GET";
  /** The address as the operation has it, where `path` has an id in it. */
  readonly template?: string;
  /** The input as the operation takes it, where it is not a body. */
  readonly given?: Record<string, unknown>;
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what Firecrawl accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "scrape-invalid-key",
    operation: "scrape",
    path: "/v2/scrape",
    input: { url: "https://example.com" },
    key: "invalid",
  },
  {
    name: "search-invalid-key",
    operation: "search",
    path: "/v2/search",
    input: { query: "open source web scraping tools", limit: 3 },
    key: "invalid",
  },
  {
    name: "scrape",
    operation: "scrape",
    path: "/v2/scrape",
    input: { url: "https://example.com" },
    key: "real",
  },
  {
    name: "scrape-formats",
    operation: "scrape",
    path: "/v2/scrape",
    input: {
      url: "https://example.com",
      formats: ["markdown", "links"],
      onlyMainContent: false,
      maxAge: 0,
    },
    key: "real",
  },
  {
    name: "scrape-unreachable",
    operation: "scrape",
    path: "/v2/scrape",
    // An address nothing answers at, so that the page cannot be reached.
    input: { url: "https://this-domain-has-no-pages-0000.invalid/" },
    key: "real",
  },
  {
    name: "search",
    operation: "search",
    path: "/v2/search",
    input: { query: "open source web scraping tools", limit: 3 },
    key: "real",
  },
  {
    name: "search-scraped",
    operation: "search",
    path: "/v2/search",
    input: {
      query: "open source web scraping tools",
      limit: 2,
      tbs: "qdr:m",
      scrapeOptions: { formats: ["markdown"] },
    },
    key: "real",
  },
  {
    name: "search-no-result",
    operation: "search",
    path: "/v2/search",
    // A phrase of nonsense in quotes, and a domain nothing is on.
    input: {
      query: '"zxqvbnm kjhgfdsa qwpoeiru 7391846205"',
      includeDomains: ["this-domain-has-no-pages-0000.invalid"],
    },
    key: "real",
  },
  {
    name: "map",
    operation: "map",
    path: "/v2/map",
    input: { url: "https://docs.firecrawl.dev", limit: 10 },
    key: "real",
  },
];

const real = process.env.FIRECRAWL_API_KEY;

function cut(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "string" && value.length > KEPT_TEXT)
    return `${value.slice(0, KEPT_TEXT)}…`;
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([name, inner]) => [name, cut(inner)]),
    );
  return value;
}

async function record(recording: Recording) {
  const method = recording.method ?? "POST";
  const response = await fetch(`${BASE}${recording.path}`, {
    method,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      authorization: `Bearer ${recording.key === "real" ? (real as string) : INVALID}`,
    },
    ...(method === "POST" ? { body: JSON.stringify(recording.input) } : {}),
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
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  );
  return {
    operation: `${method} api.firecrawl.dev${recording.template ?? recording.path}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: recording.given ?? { body: recording.input },
    request: {
      method,
      url: `${BASE}${recording.path}`,
      ...(method === "POST" ? { body: recording.input } : {}),
    },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, FIRECRAWL_API_KEY is not set`);
    continue;
  }
  const fixture = await record(recording);
  if (recording.key === "real" && fixture.response.status >= 400) {
    console.error(
      `Firecrawl answered ${fixture.response.status} to ${recording.name}; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

// A task is created, and what it found is read by the id the creation gave. Each is polled until
// it is done, and both answers are recorded: the creation says what was started, the read says
// what it took.
const TASKS = [
  {
    name: "crawl",
    create: {
      path: "/v2/crawl",
      input: { url: "https://docs.firecrawl.dev", limit: 3 },
    },
    read: { path: "/v2/crawl/{id}", name: "crawl-status" },
  },
  {
    name: "batch-scrape",
    create: {
      path: "/v2/batch/scrape",
      input: { urls: ["https://example.com", "https://example.org"] },
    },
    read: { path: "/v2/batch/scrape/{id}", name: "batch-scrape-status" },
  },
  {
    name: "extract",
    create: {
      path: "/v2/extract",
      input: {
        urls: ["https://example.com"],
        prompt: "Return the title of the page.",
      },
    },
    read: { path: "/v2/extract/{id}", name: "extract-status" },
  },
];
if (real !== undefined)
  for (const task of TASKS) {
    const created = await record({
      name: task.name,
      operation: task.name,
      path: task.create.path,
      input: task.create.input,
      key: "real",
    });
    const id = (created.response.body as { id?: unknown }).id;
    if (created.response.status >= 400 || typeof id !== "string") {
      console.error(`${task.name} was not created; nothing was written.`);
      process.exit(1);
    }
    fixtures.set(task.name, created);
    let read = created;
    for (let wait = 0; wait < 40; wait += 1) {
      await new Promise((done) => setTimeout(done, 3000));
      read = await record({
        name: task.read.name,
        operation: task.read.name,
        path: task.read.path.replace("{id}", id),
        template: task.read.path,
        method: "GET",
        given: { path: { id } },
        input: {},
        key: "real",
      });
      const status = (read.response.body as { status?: unknown }).status;
      if (status === "completed" || status === "failed") break;
    }
    fixtures.set(task.read.name, read);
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
