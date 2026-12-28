// Records real Exa responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/exa/record.ts
//   EXA_API_KEY=... bun providers/exa/record.ts
//
// Without a key the run records what Exa answers to a key it never issued (HTTP 401), which costs
// nothing. With a key it also records the successes and a search that finds nothing, which costs a
// few cents of Exa's free credit. The key is read from the environment, is never written
// anywhere, and the run refuses to write a fixture that contains it. Request headers are not
// recorded, and of the response headers only the content type is. Long lists in a response are cut
// to their first few entries (the fixture says how long each was), and each page's text is cut to
// a few hundred characters, which keeps the shape and drops the bulk.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const BASE = "https://api.exa.ai";
const KEPT_ENTRIES = 3;
const KEPT_TEXT = 400;
const INVALID = "invalid-key-that-exa-never-issued-0000";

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
// definition builds, so a definition that drifts from what Exa accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "search-invalid-key",
    operation: "search",
    path: "/search",
    input: { query: "open source search engines" },
    key: "invalid",
  },
  {
    name: "contents-invalid-key",
    operation: "contents",
    path: "/contents",
    input: { urls: ["https://example.com"], text: true },
    key: "invalid",
  },
  {
    name: "search",
    operation: "search",
    path: "/search",
    input: {
      query: "startups building open source search engines",
      numResults: 3,
    },
    key: "real",
  },
  {
    // Ten results are in the price of a search, and each result above ten costs a tenth of it.
    name: "search-20-results",
    operation: "search",
    path: "/search",
    input: {
      query: "startups building open source search engines",
      numResults: 20,
    },
    key: "real",
  },
  {
    name: "search-contents",
    operation: "search",
    path: "/search",
    input: {
      query: "latest news on solid-state batteries",
      category: "news",
      numResults: 3,
      contents: { highlights: true, text: true },
    },
    key: "real",
  },
  {
    name: "search-no-result",
    operation: "search",
    path: "/search",
    // A domain nothing is on, so that nothing can match.
    input: {
      query: "anything",
      includeDomains: ["this-domain-has-no-pages-0000.invalid"],
    },
    key: "real",
  },
  {
    name: "find-similar",
    operation: "find-similar",
    path: "/findSimilar",
    input: { url: "https://www.anthropic.com", numResults: 3 },
    key: "real",
  },
  {
    name: "contents",
    operation: "contents",
    path: "/contents",
    input: { urls: ["https://example.com"], text: true },
    key: "real",
  },
  {
    name: "answer",
    operation: "answer",
    path: "/answer",
    input: { query: "What is the boiling point of water on Mount Everest?" },
    key: "real",
  },
];

const real = process.env.EXA_API_KEY;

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
      "x-api-key": recording.key === "real" ? (real as string) : INVALID,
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
    operation: `${method} api.exa.ai${recording.template ?? recording.path}`,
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
    console.log(`${recording.name}: skipped, EXA_API_KEY is not set`);
    continue;
  }
  const fixture = await record(recording);
  if (recording.key === "real" && fixture.response.status >= 400) {
    console.error(
      `Exa answered ${fixture.response.status} to ${recording.name}; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

// An agent run: created at its cheapest effort, which Exa charges when it is created and says in
// `costDollars` then, and read again once it is done, which charges nothing more. What is read is
// the run that was created, so the second recording needs the id of the first.
if (real !== undefined) {
  const created = await record({
    name: "create-agent-run",
    operation: "create-agent-run",
    path: "/agent/runs",
    input: {
      query: "What is the capital of France? Answer in one word.",
      effort: "minimal",
    },
    key: "real",
  });
  const run = created.response.body as { id?: unknown };
  if (created.response.status !== 200 || typeof run.id !== "string") {
    console.error("The agent run was not created; nothing was written.");
    process.exit(1);
  }
  fixtures.set("create-agent-run", created);
  let read = created;
  for (let wait = 0; wait < 40; wait += 1) {
    await new Promise((done) => setTimeout(done, 3000));
    read = await record({
      name: "get-agent-run",
      operation: "get-agent-run",
      path: `/agent/runs/${run.id}`,
      template: "/agent/runs/{id}",
      method: "GET",
      given: { path: { id: run.id } },
      input: {},
      key: "real",
    });
    if ((read.response.body as { status?: unknown }).status === "completed")
      break;
  }
  fixtures.set("get-agent-run", read);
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
