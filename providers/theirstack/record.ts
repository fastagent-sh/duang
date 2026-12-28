// Records real TheirStack API responses as fixtures, for the replay check in packages/server/test.
//
//   THEIRSTACK_API_KEY=... bun providers/theirstack/record.ts
//
// Free accounts include 200 API credits (these 6 live calls consume 10 credits total: 1 for jobs
// search, 0 for empty jobs search, 3 for companies search, 3 for company technographics, 3 for
// buying intents, and 0 for catalog keywords). Only `content-type` and `x-credits-charged` are
// kept from response headers so `x-credits-remaining` and account-scoped rate-limit headers are
// never committed.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.theirstack.com";
const KEPT_ENTRIES = 3;
const INVALID = "ts_invalid_0000000000000000";
const real = process.env.THEIRSTACK_API_KEY;

interface Recording {
  readonly name: string;
  readonly method: "GET" | "POST";
  readonly operation: string;
  readonly path: string;
  readonly input: Record<string, unknown>;
  readonly query?: Record<string, string | number>;
  readonly body?: Record<string, unknown>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "search-jobs-invalid-key",
    method: "POST",
    operation: "POST api.theirstack.com/v1/jobs/search",
    path: "/v1/jobs/search",
    input: {
      body: {
        posted_at_max_age_days: 7,
        job_country_code_or: ["US"],
        job_technology_slug_or: ["typescript"],
        limit: 1,
      },
    },
    body: {
      posted_at_max_age_days: 7,
      job_country_code_or: ["US"],
      job_technology_slug_or: ["typescript"],
      limit: 1,
    },
    key: "invalid",
  },
  {
    name: "search-jobs",
    method: "POST",
    operation: "POST api.theirstack.com/v1/jobs/search",
    path: "/v1/jobs/search",
    input: {
      body: {
        posted_at_max_age_days: 7,
        job_country_code_or: ["US"],
        job_technology_slug_or: ["typescript"],
        limit: 1,
      },
    },
    body: {
      posted_at_max_age_days: 7,
      job_country_code_or: ["US"],
      job_technology_slug_or: ["typescript"],
      limit: 1,
    },
    key: "real",
  },
  {
    name: "search-jobs-empty",
    method: "POST",
    operation: "POST api.theirstack.com/v1/jobs/search",
    path: "/v1/jobs/search",
    input: {
      body: {
        posted_at_max_age_days: 7,
        job_title_or: ["zzqxjkv9nonexistentrole999"],
        limit: 1,
      },
    },
    body: {
      posted_at_max_age_days: 7,
      job_title_or: ["zzqxjkv9nonexistentrole999"],
      limit: 1,
    },
    key: "real",
  },
  {
    name: "search-companies",
    method: "POST",
    operation: "POST api.theirstack.com/v1/companies/search",
    path: "/v1/companies/search",
    input: {
      body: {
        company_country_code_or: ["US"],
        company_technology_slug_or: ["typescript"],
        limit: 1,
      },
    },
    body: {
      company_country_code_or: ["US"],
      company_technology_slug_or: ["typescript"],
      limit: 1,
    },
    key: "real",
  },
  {
    name: "technographics",
    method: "POST",
    operation: "POST api.theirstack.com/v1/companies/technologies",
    path: "/v1/companies/technologies",
    input: {
      body: {
        company_domain: "stripe.com",
        limit: 5,
      },
    },
    body: {
      company_domain: "stripe.com",
      limit: 5,
    },
    key: "real",
  },
  {
    name: "buying-intents",
    method: "POST",
    operation: "POST api.theirstack.com/v1/companies/buying_intents",
    path: "/v1/companies/buying_intents",
    input: {
      body: {
        company_domain: "stripe.com",
        limit: 5,
      },
    },
    body: {
      company_domain: "stripe.com",
      limit: 5,
    },
    key: "real",
  },
  {
    name: "catalog-keywords",
    method: "GET",
    operation: "GET api.theirstack.com/v0/catalog/keywords",
    path: "/v0/catalog/keywords",
    input: {
      query: {
        name_pattern: "react",
        limit: 3,
      },
    },
    query: {
      name_pattern: "react",
      limit: 3,
    },
    key: "real",
  },
];

function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(sanitize);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [name, sanitize(entry)]),
    );
  }
  if (typeof value === "string" && value.length > 800)
    return `${value.slice(0, 800)}...`;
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
  const headers: Record<string, string> = {
    "content-type": response.headers.get("content-type") ?? "",
  };
  const charged = response.headers.get("x-credits-charged");
  if (charged !== null) headers["x-credits-charged"] = charged;
  return {
    operation: recording.operation,
    recorded_at: new Date().toISOString(),
    input: recording.input,
    request: {
      method: recording.method,
      url,
      ...(recording.body !== undefined ? { body: recording.body } : {}),
    },
    response: {
      status: response.status,
      headers,
      body: sanitize(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, THEIRSTACK_API_KEY is not set`);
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
      `${recording.name}: TheirStack answered ${fixture.response.status}; nothing was written.`,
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
  console.log(
    `${name}: status ${fixture.response.status}, x-credits-charged=${fixture.response.headers["x-credits-charged"] ?? "none"}`,
  );
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
