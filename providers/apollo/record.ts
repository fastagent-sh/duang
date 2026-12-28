// Records real Apollo responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/apollo/record.ts
//   APOLLO_API_KEY=... bun providers/apollo/record.ts
//
// Without a key the run records what Apollo answers to a key it never issued (HTTP 401), which
// costs nothing. With a key it also records the successes and a match of no one, which takes a few
// credits of the account: one for a person, one for a company and one for a page of companies.
// Searching people is free. The key is read from the environment, is never written anywhere, and
// the run refuses to write a fixture that contains it. The key is sent in a header, so it is in no
// recorded address. Request headers are not recorded, and of the response headers only the content
// type is. A list in a response is cut to its first few entries (the fixture says how long it
// was), and long text is cut to a few hundred characters.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings, subject } from "../record";

const ORIGIN = "https://api.apollo.io/api/v1";
const KEPT_ENTRIES = 2;
const KEPT_TEXT = 300;
const INVALID = "invalid-key-that-apollo-never-issued-0000";
const PATHS = {
  "match-person": { method: "POST", path: "/people/match" },
  "enrich-organization": { method: "GET", path: "/organizations/enrich" },
  "search-people": { method: "POST", path: "/mixed_people/api_search" },
  "search-organizations": { method: "POST", path: "/mixed_companies/search" },
} as const;

const PERSON = subject("name");

interface Recording {
  readonly name: string;
  readonly operation: keyof typeof PATHS;
  /** What the operation is given. */
  readonly input: Record<string, unknown>;
  /** The query the definition builds from it, written out: Apollo takes everything there. */
  readonly query: readonly (readonly [string, string])[];
  /** The real key, or one that Apollo has never issued. */
  readonly key: "real" | "invalid";
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what Apollo accepted is caught. The people
// are the ones in Apollo's own documentation, who are public.
const RECORDINGS: readonly Recording[] = [
  {
    name: "match-person-invalid-key",
    operation: "match-person",
    input: { name: PERSON.value, domain: "apollo.io" },
    query: [
      ["name", PERSON.value],
      ["domain", "apollo.io"],
    ],
    key: "invalid",
  },
  {
    name: "enrich-organization-invalid-key",
    operation: "enrich-organization",
    input: { domain: "apollo.io" },
    query: [["domain", "apollo.io"]],
    key: "invalid",
  },
  {
    name: "search-people-invalid-key",
    operation: "search-people",
    input: { titles: ["head of marketing"], per_page: 2 },
    query: [
      ["person_titles[]", "head of marketing"],
      ["per_page", "2"],
    ],
    key: "invalid",
  },
  {
    name: "search-organizations-invalid-key",
    operation: "search-organizations",
    input: { name: "apollo", per_page: 2 },
    query: [
      ["q_organization_name", "apollo"],
      ["per_page", "2"],
    ],
    key: "invalid",
  },
  {
    name: "match-person",
    operation: "match-person",
    input: { name: PERSON.value, domain: "apollo.io" },
    query: [
      ["name", PERSON.value],
      ["domain", "apollo.io"],
    ],
    key: "real",
  },
  {
    name: "match-person-no-result",
    operation: "match-person",
    // A name that no one has, at a company that has no such person.
    input: { name: "Zxqvbnm Kjhgfdsa", domain: "apollo.io" },
    query: [
      ["name", "Zxqvbnm Kjhgfdsa"],
      ["domain", "apollo.io"],
    ],
    key: "real",
  },
  {
    name: "enrich-organization",
    operation: "enrich-organization",
    input: { domain: "apollo.io" },
    query: [["domain", "apollo.io"]],
    key: "real",
  },
  {
    name: "search-people",
    operation: "search-people",
    input: { titles: ["head of marketing"], per_page: 2 },
    query: [
      ["person_titles[]", "head of marketing"],
      ["per_page", "2"],
    ],
    key: "real",
  },
  {
    name: "search-people-page-2",
    operation: "search-people",
    input: { titles: ["head of marketing"], per_page: 2, page: 2 },
    query: [
      ["person_titles[]", "head of marketing"],
      ["page", "2"],
      ["per_page", "2"],
    ],
    key: "real",
  },
  {
    name: "search-organizations",
    operation: "search-organizations",
    input: { name: "apollo", per_page: 2 },
    query: [
      ["q_organization_name", "apollo"],
      ["per_page", "2"],
    ],
    key: "real",
  },
];

const real = process.env.APOLLO_API_KEY;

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

/** How long each list was, one level down, since Apollo nests what it found under a name. */
function lengths(body: unknown): Record<string, number> {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return {};
  return Object.fromEntries(
    Object.entries(body).flatMap(([name, value]) =>
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  );
}

async function record(recording: Recording) {
  const { method, path } = PATHS[recording.operation];
  const url = `${ORIGIN}${path}?${new URLSearchParams(recording.query as [string, string][])}`;
  const response = await fetch(url, {
    method,
    headers: {
      accept: "application/json",
      "x-api-key": recording.key === "real" ? (real as string) : INVALID,
    },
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
    operation: `apollo/${recording.operation}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths(body),
    input: recording.input,
    request: { method, url },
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
    console.log(`${recording.name}: skipped, APOLLO_API_KEY is not set`);
    continue;
  }
  if (
    recording.key === "real" &&
    JSON.stringify(recording.input).includes(PERSON.value) &&
    !PERSON.real
  ) {
    console.log(`${recording.name}: skipped, no person is named to ask about`);
    continue;
  }
  const fixture = await record(recording);
  if (recording.key === "real" && fixture.response.status >= 400) {
    console.error(
      `Apollo answered ${fixture.response.status} to ${recording.name}; nothing was written.`,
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
