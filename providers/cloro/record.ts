// Records real cloro responses as fixtures, for the replay check in packages/server/test.
//
//   CLORO_API_KEY=... bun providers/cloro/record.ts
//
// Free accounts include 500 credits/month with 1 concurrent request, so recordings run serially.
// The key is read from the environment, is never written anywhere, and the run refuses to write a
// fixture that contains it. Only `content-type` and `x-credits-charged` are kept from response
// headers (never `x-credits-remaining`).

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.cloro.dev";
const KEPT_ENTRIES = 3;
const INVALID = "sk_invalid_000000000000";
const real = process.env.CLORO_API_KEY;

interface Recording {
  readonly name: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly query?: Record<string, string>;
  readonly body?: Record<string, unknown>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "monitor-google-invalid-key",
    method: "POST",
    path: "/v1/monitor/google",
    body: { query: "cloudflare workers", country: "US" },
    key: "invalid",
  },
  {
    name: "get-countries",
    method: "GET",
    path: "/v1/countries",
    query: { model: "chatgpt" },
    key: "real",
  },
  {
    name: "get-states",
    method: "GET",
    path: "/v1/states",
    query: { country: "US" },
    key: "real",
  },
  {
    name: "monitor-google",
    method: "POST",
    path: "/v1/monitor/google",
    body: { query: "cloudflare workers", country: "US" },
    key: "real",
  },
  {
    name: "monitor-ai-mode",
    method: "POST",
    path: "/v1/monitor/aimode",
    body: { prompt: "best open source CRM for startups", country: "DE" },
    key: "real",
  },
  {
    name: "monitor-chatgpt",
    method: "POST",
    path: "/v1/monitor/chatgpt",
    body: { prompt: "best CRM for startups", country: "US" },
    key: "real",
  },
];

/** Every list cut to its first entries, at any depth, and long text trimmed for compact fixtures. */
function cut(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [name, cut(entry)]),
    );
  if (typeof value === "string" && value.length > 1500)
    return `${value.slice(0, 1500)}...`;
  return value;
}

async function record(recording: Recording, secret: string) {
  const url = new URL(`${ORIGIN}${recording.path}`);
  if (recording.query) {
    for (const [k, v] of Object.entries(recording.query)) {
      url.searchParams.set(k, v);
    }
  }
  const headers: Record<string, string> = {
    accept: "application/json",
    authorization: `Bearer ${secret}`,
  };
  if (recording.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  const response = await fetch(url, {
    method: recording.method,
    headers,
    ...(recording.body === undefined
      ? {}
      : { body: JSON.stringify(recording.body) }),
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
  const charged = response.headers.get("x-credits-charged");
  if (charged !== null) keptHeaders["x-credits-charged"] = charged;
  return {
    operation: `${recording.method} ${url.host}${url.pathname}`,
    recorded_at: new Date().toISOString(),
    input: {
      ...(recording.query === undefined ? {} : { query: recording.query }),
      ...(recording.body === undefined ? {} : { body: recording.body }),
    },
    request: {
      method: recording.method,
      url: url.toString(),
      ...(recording.body === undefined ? {} : { body: recording.body }),
    },
    response: {
      status: response.status,
      headers: keptHeaders,
      body: cut(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, CLORO_API_KEY is not set`);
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
      `${recording.name}: cloro answered ${fixture.response.status}; nothing was written.`,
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

for (const [name, fixture] of fixtures)
  console.log(
    `${name}: status ${fixture.response.status}, x-credits-charged=${fixture.response.headers["x-credits-charged"] ?? "none"}`,
  );

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
