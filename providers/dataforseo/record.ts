// Records real DataForSEO responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/dataforseo/record.ts
//   DATAFORSEO_LOGIN=... DATAFORSEO_PASSWORD=... bun providers/dataforseo/record.ts
//   ... bun providers/dataforseo/record.ts keyword-ideas-invalid-input
//
// Names after the command limit the run to those recordings, so that one is recorded again without
// paying for the others.
//
// Without a login the run records what DataForSEO answers to a login it never issued (HTTP 401),
// which costs nothing. With one it also records the successes, which cost about a quarter of a
// dollar of the account's balance: two requests for search volume and three for keyword ideas (a
// search volume costs about $0.075, ideas about $0.013), and a call of each of the other families
// (Google results live and as a task, backlinks, domain rank, ranked keywords, a page, technologies
// and trends), each a cent or less. Every answer says what it charged, in dollars, as `cost`.
//
// The login and the password are read from the environment, are never written anywhere, and the
// run refuses to write a fixture that contains either. They are sent in a header, so they are in
// no recorded address. Request headers are not recorded, and of the response headers only the
// content type is. A list in a response is cut to its first few entries (the fixture says how
// long it was), and long text is cut to a few hundred characters.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.dataforseo.com";
const KEPT_ENTRIES = 5;
const KEPT_TEXT = 300;
const INVALID_LOGIN = "nobody@example.com";
const INVALID_PASSWORD = "a-password-that-dataforseo-never-issued";
const PATHS = {
  "search-volume": "/v3/keywords_data/google_ads/search_volume/live",
  "keyword-ideas": "/v3/dataforseo_labs/google/keyword_ideas/live",
  "serp-live-regular": "/v3/serp/google/organic/live/regular",
  "serp-live-advanced": "/v3/serp/google/organic/live/advanced",
  "serp-task-post": "/v3/serp/google/organic/task_post",
  "backlinks-summary": "/v3/backlinks/summary/live",
  "domain-rank-overview":
    "/v3/dataforseo_labs/google/domain_rank_overview/live",
  "ranked-keywords": "/v3/dataforseo_labs/google/ranked_keywords/live",
  "instant-pages": "/v3/on_page/instant_pages",
  "domain-technologies":
    "/v3/domain_analytics/technologies/domain_technologies/live",
  "trends-explore": "/v3/keywords_data/google_trends/explore/live",
} as const;

interface Recording {
  readonly name: string;
  readonly operation: keyof typeof PATHS | "serp-task-get";
  /** What the operation is given. */
  readonly input: Record<string, unknown>;
  /** The body the definition builds from it, written out. */
  readonly body: unknown;
  /** A login that DataForSEO issued, or one it never did. */
  readonly key: "real" | "invalid";
  /** An address that has an id in it: where it is, and what it is with the id. */
  readonly at?: { readonly template: string; readonly path: string };
}

const VOLUME_INPUT = {
  keywords: ["coffee maker", "espresso machine"],
  location_code: 2840,
  language_code: "en",
};
const IDEAS_INPUT = {
  keywords: ["coffee maker"],
  location_code: 2840,
  language_code: "en",
  limit: 10,
};
// Words that no one searches for.
const GIBBERISH = "zxqvbnmkjhgfdsa qwpoeiruty";
const NO_DATA_INPUT = { keywords: [GIBBERISH], location_code: 2840 };
const NO_IDEAS_INPUT = {
  keywords: [GIBBERISH],
  location_code: 2840,
  language_code: "en",
  limit: 10,
};
const SERP = {
  keyword: "coffee maker",
  location_code: 2840,
  language_code: "en",
  depth: 10,
};
const DOMAIN = {
  target: "dataforseo.com",
  location_code: 2840,
  language_code: "en",
};
const PAGE_2_INPUT = { ...IDEAS_INPUT, offset: 10 };
// A location that does not exist, which DataForSEO refuses without charging.
const INVALID_INPUT = { ...IDEAS_INPUT, location_code: 99999999 };

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what DataForSEO accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "search-volume-invalid-key",
    operation: "search-volume",
    input: VOLUME_INPUT,
    body: [VOLUME_INPUT],
    key: "invalid",
  },
  {
    name: "keyword-ideas-invalid-key",
    operation: "keyword-ideas",
    input: IDEAS_INPUT,
    body: [IDEAS_INPUT],
    key: "invalid",
  },
  {
    name: "search-volume",
    operation: "search-volume",
    input: VOLUME_INPUT,
    body: [VOLUME_INPUT],
    key: "real",
  },
  {
    name: "search-volume-no-data",
    operation: "search-volume",
    input: NO_DATA_INPUT,
    body: [NO_DATA_INPUT],
    key: "real",
  },
  {
    name: "keyword-ideas",
    operation: "keyword-ideas",
    input: IDEAS_INPUT,
    body: [IDEAS_INPUT],
    key: "real",
  },
  {
    name: "keyword-ideas-page-2",
    operation: "keyword-ideas",
    input: PAGE_2_INPUT,
    body: [PAGE_2_INPUT],
    key: "real",
  },
  {
    name: "keyword-ideas-invalid-input",
    operation: "keyword-ideas",
    input: INVALID_INPUT,
    body: [INVALID_INPUT],
    key: "real",
  },
  {
    name: "keyword-ideas-no-result",
    operation: "keyword-ideas",
    input: NO_IDEAS_INPUT,
    body: [NO_IDEAS_INPUT],
    key: "real",
  },
  ...(
    [
      ["serp-live-regular", "serp-live-regular", SERP],
      ["serp-live-advanced", "serp-live-advanced", SERP],
      ["backlinks-summary", "backlinks-summary", { target: "dataforseo.com" }],
      ["domain-rank-overview", "domain-rank-overview", DOMAIN],
      ["ranked-keywords", "ranked-keywords", { ...DOMAIN, limit: 3 }],
      ["instant-pages", "instant-pages", { url: "https://dataforseo.com" }],
      [
        "domain-technologies",
        "domain-technologies",
        { target: "dataforseo.com" },
      ],
      [
        "trends-explore",
        "trends-explore",
        { keywords: ["coffee"], location_name: "United States" },
      ],
    ] as const
  ).map(
    ([name, operation, input]): Recording => ({
      name,
      operation,
      input,
      body: [input],
      key: "real",
    }),
  ),
];

const login = process.env.DATAFORSEO_LOGIN;
const password = process.env.DATAFORSEO_PASSWORD;
const credentials = login !== undefined && password !== undefined;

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

/** How long each list that was cut was, by where it is in the body. */
function lengths(
  value: unknown,
  path = "",
  found: Record<string, number> = {},
): Record<string, number> {
  if (Array.isArray(value)) {
    if (value.length > KEPT_ENTRIES) found[path || "."] = value.length;
    value.slice(0, KEPT_ENTRIES).forEach((inner, at) => {
      lengths(inner, `${path}[${at}]`, found);
    });
  } else if (typeof value === "object" && value !== null)
    for (const [name, inner] of Object.entries(value))
      lengths(inner, path === "" ? name : `${path}.${name}`, found);
  return found;
}

async function record(recording: Recording) {
  const path =
    recording.operation === "serp-task-get"
      ? (recording.at?.path as string)
      : PATHS[recording.operation];
  const method = recording.operation === "serp-task-get" ? "GET" : "POST";
  const real = recording.key === "real";
  const response = await fetch(`${ORIGIN}${path}`, {
    method,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      authorization: `Basic ${btoa(
        real ? `${login}:${password}` : `${INVALID_LOGIN}:${INVALID_PASSWORD}`,
      )}`,
    },
    ...(method === "POST" ? { body: JSON.stringify(recording.body) } : {}),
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
    operation: `${method} api.dataforseo.com${recording.at?.template ?? path}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths(body),
    input:
      recording.at === undefined ? { body: recording.body } : recording.input,
    request: {
      method,
      url: `${ORIGIN}${path}`,
      ...(method === "POST" ? { body: recording.body } : {}),
    },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
const only = process.argv.slice(2);
for (const recording of RECORDINGS) {
  if (only.length > 0 && !only.includes(recording.name)) continue;
  if (recording.key === "real" && !credentials) {
    console.log(`${recording.name}: skipped, no DATAFORSEO_LOGIN and PASSWORD`);
    continue;
  }
  const fixture = await record(recording);
  if (recording.key === "real" && fixture.response.status >= 400) {
    console.error(
      `DataForSEO answered ${fixture.response.status} to ${recording.name}; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

// A task is posted, which is charged, and read by its id once it is ready, which is not. Both
// answers are recorded.
if (credentials && (only.length === 0 || only.includes("serp-task-post"))) {
  const posted = await record({
    name: "serp-task-post",
    operation: "serp-task-post",
    input: SERP,
    body: [SERP],
    key: "real",
  });
  const id = (posted.response.body as { tasks?: readonly { id?: unknown }[] })
    .tasks?.[0]?.id;
  if (posted.response.status !== 200 || typeof id !== "string") {
    console.error("The task was not posted; nothing was written.");
    process.exit(1);
  }
  fixtures.set("serp-task-post", posted);
  let read = posted;
  for (let wait = 0; wait < 30; wait += 1) {
    await new Promise((done) => setTimeout(done, 5000));
    read = await record({
      name: "serp-task-get",
      operation: "serp-task-get",
      input: { path: { id } },
      body: undefined,
      key: "real",
      at: {
        template: "/v3/serp/google/organic/task_get/regular/{id}",
        path: `/v3/serp/google/organic/task_get/regular/${id}`,
      },
    });
    const code = (
      read.response.body as { tasks?: readonly { status_code?: unknown }[] }
    ).tasks?.[0]?.status_code;
    if (code === 20000) break;
  }
  fixtures.set("serp-task-get", read);
}

const files = [...fixtures].map(
  ([name, fixture]) => [name, `${JSON.stringify(fixture, null, 2)}\n`] as const,
);
for (const secret of [login, password, INVALID_PASSWORD])
  if (
    secret !== undefined &&
    files.some(([, content]) => content.includes(secret))
  ) {
    console.error(
      "A login or password appears in a response; nothing was written.",
    );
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
