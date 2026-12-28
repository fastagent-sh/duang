// Records real The Companies API responses as fixtures, for the replay check in packages/server/test.
//
//   THE_COMPANIES_API_API_KEY=... bun providers/the-companies-api/record.ts
//
// New accounts receive 500 free credits (these 7 real calls take 13 credits total). The token is
// read from the environment, is never written anywhere, and the run refuses to write a fixture
// that contains it. `meta.credits` is removed from recorded fixtures so account balances are never
// committed, while `meta.cost` and pagination fields are kept for replay.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings, subject } from "../record";

const ORIGIN = "https://api.thecompaniesapi.com";
const KEPT_ENTRIES = 3;
const INVALID = "tca_invalid_0000000000";
const real = process.env.THE_COMPANIES_API_API_KEY;
const EMAIL = subject("email");

interface Recording {
  readonly name: string;
  readonly method: "GET" | "POST";
  readonly operation: string;
  readonly path: string;
  readonly input: Record<string, unknown>;
  readonly query?: Record<string, string | number | readonly string[]>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "fetch-company-invalid-key",
    method: "GET",
    operation: "GET api.thecompaniesapi.com/v2/companies/{domain}",
    path: "/v2/companies/stripe.com",
    input: { path: { domain: "stripe.com" } },
    key: "invalid",
  },
  {
    name: "fetch-company",
    method: "GET",
    operation: "GET api.thecompaniesapi.com/v2/companies/{domain}",
    path: "/v2/companies/stripe.com",
    input: { path: { domain: "stripe.com" } },
    key: "real",
  },
  {
    name: "search-companies",
    method: "GET",
    operation: "GET api.thecompaniesapi.com/v2/companies",
    path: "/v2/companies",
    input: { query: { search: "stripe", size: 3 } },
    query: { search: "stripe", size: 3 },
    key: "real",
  },
  {
    name: "search-similar-companies",
    method: "GET",
    operation: "GET api.thecompaniesapi.com/v2/companies/similar",
    path: "/v2/companies/similar",
    input: { query: { domains: ["linear.app", "figma.com"], size: 3 } },
    query: { domains: ["linear.app", "figma.com"], size: 3 },
    key: "real",
  },
  {
    name: "fetch-company-by-email",
    method: "GET",
    operation: "GET api.thecompaniesapi.com/v2/companies/by-email",
    path: "/v2/companies/by-email",
    input: { query: { email: EMAIL.value } },
    query: { email: EMAIL.value },
    key: "real",
  },
  {
    name: "fetch-company-context",
    method: "GET",
    operation: "GET api.thecompaniesapi.com/v2/companies/{domain}/context",
    path: "/v2/companies/linear.app/context",
    input: { path: { domain: "linear.app" } },
    key: "real",
  },
  {
    name: "count-companies",
    method: "GET",
    operation: "GET api.thecompaniesapi.com/v2/companies/count",
    path: "/v2/companies/count",
    input: { query: { search: "stripe" } },
    query: { search: "stripe" },
    key: "real",
  },
  {
    name: "search-industries",
    method: "GET",
    operation: "GET api.thecompaniesapi.com/v2/industries",
    path: "/v2/industries",
    input: { query: { search: "software", size: 3 } },
    query: { search: "software", size: 3 },
    key: "real",
  },
];

/** Every list cut to its first entries, long text trimmed, and account balance `meta.credits` dropped. */
function sanitize(value: unknown, key?: string): unknown {
  if (Array.isArray(value))
    return value.slice(0, KEPT_ENTRIES).map((entry) => sanitize(entry));
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value)
      .filter(([name]) => !(key === "meta" && name === "credits"))
      .map(([name, entry]) => [name, sanitize(entry, name)]);
    return Object.fromEntries(entries);
  }
  if (typeof value === "string" && value.length > 1000)
    return `${value.slice(0, 1000)}...`;
  return value;
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | readonly string[]>,
): string {
  if (query === undefined) return `${ORIGIN}${path}`;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (Array.isArray(v)) {
      for (const item of v) params.append(k, String(item));
    } else {
      params.set(k, String(v));
    }
  }
  const qs = params.toString();
  return qs ? `${ORIGIN}${path}?${qs}` : `${ORIGIN}${path}`;
}

async function record(recording: Recording, secret: string) {
  const url = buildUrl(recording.path, recording.query);
  const response = await fetch(url, {
    method: recording.method,
    headers: {
      accept: "application/json",
      authorization: `Basic ${secret}`,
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
    operation: recording.operation,
    recorded_at: new Date().toISOString(),
    input: recording.input,
    request: {
      method: recording.method,
      url,
    },
    response: {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") ?? "",
      },
      body: sanitize(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(
      `${recording.name}: skipped, THE_COMPANIES_API_API_KEY is not set`,
    );
    continue;
  }
  if (recording.name === "fetch-company-by-email" && !EMAIL.real) {
    console.log(`${recording.name}: skipped, no person is named to ask about`);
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
      `${recording.name}: The Companies API answered ${fixture.response.status}; nothing was written.`,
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
    console.error("A token appears in a response; nothing was written.");
    process.exit(1);
  }

const directory = new URL("./fixtures/", import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [name, content] of files)
  writeFileSync(new URL(`${name}.json`, directory), content);

for (const [name, fixture] of fixtures) {
  const cost =
    typeof fixture.response.body === "object" && fixture.response.body !== null
      ? (fixture.response.body as { meta?: { cost?: number } }).meta?.cost
      : undefined;
  console.log(
    `${name}: status ${fixture.response.status}, meta.cost=${cost ?? "none"}`,
  );
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
