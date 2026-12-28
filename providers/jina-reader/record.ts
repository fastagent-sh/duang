// Records real Jina Reader responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/jina-reader/record.ts
//   JINA_READER_API_KEY=... bun providers/jina-reader/record.ts
//
// Without a key the run records the free anonymous endpoints (`list-models`, `get-model`,
// `segment`), the unauthenticated `read` responses, and invalid-key 401 rejections. With
// `JINA_READER_API_KEY` set it also records the keyed operations (`search`, `embed`, `rerank`,
// `classify`, `transcribe`), spending a small number of tokens on the key. The key is read from
// the environment, is never written anywhere, and the run refuses to write a fixture that contains
// it. Request headers are not recorded, and of the response headers only the content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const READER = "https://r.jina.ai";
const SEARCH = "https://s.jina.ai";
const API = "https://api.jina.ai";
const SEGMENT = "https://segment.jina.ai";
const KEPT_ENTRIES = 3;
const KEPT_FIELDS = 12;
const KEPT_ROW = 12;
const KEPT_TEXT = 1200;
const INVALID_KEY = "jina_invalid_key_that_jina_never_issued_0000";
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";

const realKey = process.env.JINA_READER_API_KEY;

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly input: Record<string, unknown>;
  readonly url: string;
  readonly method?: "POST";
  readonly body?: unknown;
  readonly key?: "real" | "invalid";
  readonly allowStatus?: readonly number[];
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what Jina accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "read",
    operation: "POST r.jina.ai/",
    input: { body: { url: "https://example.com" } },
    url: `${READER}/`,
    method: "POST",
    body: { url: "https://example.com" },
  },
  {
    name: "read-no-result",
    operation: "POST r.jina.ai/",
    input: { body: { url: "https://zzqxjkv-no-such-host-9981.example" } },
    url: `${READER}/`,
    method: "POST",
    body: { url: "https://zzqxjkv-no-such-host-9981.example" },
    allowStatus: [422],
  },
  {
    name: "read-invalid-key",
    operation: "POST r.jina.ai/",
    input: { body: { url: "https://example.com" } },
    url: `${READER}/`,
    method: "POST",
    body: { url: "https://example.com" },
    key: "invalid",
    allowStatus: [401],
  },
  {
    name: "search-invalid-key",
    operation: "POST s.jina.ai/",
    input: {
      body: { q: "jina reader", num: 2, respondWith: "no-content" },
    },
    url: `${SEARCH}/`,
    method: "POST",
    body: { q: "jina reader", num: 2, respondWith: "no-content" },
    key: "invalid",
    allowStatus: [401],
  },
  {
    name: "embed-invalid-key",
    operation: "POST api.jina.ai/v1/embeddings",
    input: {
      body: {
        model: "jina-embeddings-v3",
        input: ["hello"],
      },
    },
    url: `${API}/v1/embeddings`,
    method: "POST",
    body: {
      model: "jina-embeddings-v3",
      input: ["hello"],
    },
    key: "invalid",
    allowStatus: [401],
  },
  {
    name: "search",
    operation: "POST s.jina.ai/",
    input: {
      body: {
        q: "jina reader",
        num: 3,
        site: "github.com",
        respondWith: "no-content",
      },
    },
    url: `${SEARCH}/`,
    method: "POST",
    body: {
      q: "jina reader",
      num: 3,
      site: "github.com",
      respondWith: "no-content",
    },
    key: "real",
  },
  {
    name: "search-content",
    operation: "POST s.jina.ai/",
    input: {
      body: {
        q: "example domain",
        num: 1,
      },
    },
    url: `${SEARCH}/`,
    method: "POST",
    body: {
      q: "example domain",
      num: 1,
    },
    key: "real",
  },
  {
    name: "search-no-result",
    operation: "POST s.jina.ai/",
    input: {
      body: {
        q: "zzqxjkv9981nosuchquery9981",
        site: "example.invalid",
        respondWith: "no-content",
      },
    },
    url: `${SEARCH}/`,
    method: "POST",
    body: {
      q: "zzqxjkv9981nosuchquery9981",
      site: "example.invalid",
      respondWith: "no-content",
    },
    key: "real",
    allowStatus: [422],
  },
  {
    name: "embed",
    operation: "POST api.jina.ai/v1/embeddings",
    input: {
      body: {
        model: "jina-embeddings-v3",
        task: "retrieval.passage",
        input: ["Organic skincare for sensitive skin", "Bio-Hautpflege"],
      },
    },
    url: `${API}/v1/embeddings`,
    method: "POST",
    body: {
      model: "jina-embeddings-v3",
      task: "retrieval.passage",
      input: ["Organic skincare for sensitive skin", "Bio-Hautpflege"],
    },
    key: "real",
  },
  {
    name: "rerank",
    operation: "POST api.jina.ai/v1/rerank",
    input: {
      body: {
        model: "jina-reranker-v3",
        query: "How to reset a password",
        documents: ["Reset your password in settings.", "Our pricing plans."],
        top_n: 1,
      },
    },
    url: `${API}/v1/rerank`,
    method: "POST",
    body: {
      model: "jina-reranker-v3",
      query: "How to reset a password",
      documents: ["Reset your password in settings.", "Our pricing plans."],
      top_n: 1,
    },
    key: "real",
  },
  {
    name: "classify",
    operation: "POST api.jina.ai/v1/classify",
    input: {
      body: {
        model: "jina-embeddings-v3",
        input: ["The battery lasts all day", "The screen cracked at once"],
        labels: ["praise", "complaint"],
      },
    },
    url: `${API}/v1/classify`,
    method: "POST",
    body: {
      model: "jina-embeddings-v3",
      input: ["The battery lasts all day", "The screen cracked at once"],
      labels: ["praise", "complaint"],
    },
    key: "real",
  },
  {
    name: "transcribe",
    operation: "POST api.jina.ai/v1/chat/completions",
    input: {
      body: {
        model: "jina-ocr-v1",
        stream: false,
        max_completion_tokens: 16,
        messages: [
          {
            role: "user",
            content: [
              { type: "image_url", image_url: { url: TINY_PNG } },
              { type: "text", text: "Extract text." },
            ],
          },
        ],
      },
    },
    url: `${API}/v1/chat/completions`,
    method: "POST",
    body: {
      model: "jina-ocr-v1",
      stream: false,
      max_completion_tokens: 16,
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: TINY_PNG } },
            { type: "text", text: "Extract text." },
          ],
        },
      ],
    },
    key: "real",
  },
  {
    name: "list-models",
    operation: "GET api.jina.ai/v1/models",
    input: {},
    url: `${API}/v1/models`,
  },
  {
    name: "get-model",
    operation: "GET api.jina.ai/v1/models/{model_id}",
    input: { path: { model_id: "jina-embeddings-v3" } },
    url: `${API}/v1/models/jina-embeddings-v3`,
  },
  {
    name: "segment",
    operation: "POST segment.jina.ai/",
    input: {
      body: {
        content: "Hello world. This is a test. Another sentence here.",
        max_chunk_length: 20,
        return_chunks: true,
      },
    },
    url: `${SEGMENT}/`,
    method: "POST",
    body: {
      content: "Hello world. This is a test. Another sentence here.",
      max_chunk_length: 20,
      return_chunks: true,
    },
  },
];

// Fields that metering or response classification reads must survive field truncation.
const KEPT_KEYS = new Set(["usage", "meta", "data", "results", "choices"]);

/** Every list cut to its first entries, every large object trimmed, and huge strings shortened. */
function cut(value: unknown): unknown {
  if (typeof value === "string")
    return value.length > KEPT_TEXT ? `${value.slice(0, KEPT_TEXT)}…` : value;
  // A short row of plain values is one record (a candle, a price level), not a list to shorten.
  if (
    Array.isArray(value) &&
    value.length <= KEPT_ROW &&
    value.every((entry) => typeof entry !== "object" || entry === null)
  )
    return value;
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value);
    const head = entries.slice(0, KEPT_FIELDS);
    const headNames = new Set(head.map(([name]) => name));
    const tail = entries.filter(
      ([name]) => KEPT_KEYS.has(name) && !headNames.has(name),
    );
    return Object.fromEntries(
      [...head, ...tail].map(([name, entry]) => [name, cut(entry)]),
    );
  }
  return value;
}

async function record(recording: Recording) {
  const token =
    recording.key === "real"
      ? realKey
      : recording.key === "invalid"
        ? INVALID_KEY
        : undefined;
  const response = await fetch(recording.url, {
    method: recording.method ?? "GET",
    headers: {
      accept: "application/json",
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      ...(recording.body === undefined
        ? {}
        : { "content-type": "application/json" }),
    },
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
  const entries: [string, unknown][] =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? Object.entries(body)
      : [];
  // How long each cut list was, so that what a request returned is not lost with the entries.
  const lengths = Object.fromEntries([
    ...(Array.isArray(body) && body.length > KEPT_ENTRIES
      ? [["(body)", body.length]]
      : []),
    ...entries.flatMap(([name, value]) =>
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  ]);
  return {
    operation: recording.operation,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: recording.input,
    request: {
      method: recording.method ?? "GET",
      url: recording.url,
      ...(recording.body === undefined ? {} : { body: recording.body }),
    },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut(body),
    },
  };
}

const planned = RECORDINGS.filter(
  (recording) => recording.key !== "real" || realKey !== undefined,
);
const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of planned) {
  const fixture = await record(recording);
  const allowed = recording.allowStatus ?? [200];
  if (!allowed.includes(fixture.response.status)) {
    console.error(
      `${recording.name}: Jina answered ${fixture.response.status}; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

const directory = new URL("./fixtures/", import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [name, fixture] of fixtures) {
  const serialized = `${JSON.stringify(fixture, null, 2)}\n`;
  if (
    realKey !== undefined &&
    realKey.length > 0 &&
    serialized.includes(realKey)
  ) {
    console.error(`${name}: fixture contained the API key; refusing to write.`);
    process.exit(1);
  }
  writeFileSync(new URL(`${name}.json`, directory), serialized);
}

for (const [name, fixture] of fixtures)
  console.log(`${name}: status ${fixture.response.status}`);

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
