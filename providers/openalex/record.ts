// Records real OpenAlex responses as fixtures, for the replay check in packages/server/test.
//
//   OPENALEX_API_KEY=... bun providers/openalex/record.ts
//
// A key is optional here: OpenAlex answers a request with none, on a daily budget of $0.10 that is
// shared with everyone on the same address, and a search costs $0.001 of it, so the few requests
// below fit. The answer is the same with or without a key, except that without one `meta.notice`
// advises to get a key; that notice is dropped from what is written, as it says nothing of what
// was asked. The key is read from the environment, is never written anywhere, and the run refuses
// to write a fixture that contains it. It is sent in a header, so it is in no recorded address.
// Request headers are not recorded, and of the response headers only the content type is. A list
// in a response is cut to its first entries (the fixture says how long it was).

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings, subject } from "../record";

const AUTHOR = subject("name");
const ORIGIN = "https://api.openalex.org";
const KEPT_ENTRIES = 3;
const INVALID = "invalid-key-that-openalex-never-issued-0000";
const real = process.env.OPENALEX_API_KEY;

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly input: Record<string, unknown>;
  readonly url: string;
  /** The real key (when there is one), or one that OpenAlex has never issued. */
  readonly key: "real" | "invalid";
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what OpenAlex accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "search-works",
    operation: "search-works",
    input: {
      search: "attention is all you need",
      per_page: 3,
      select: "id,doi,display_name,publication_year,cited_by_count,authorships",
    },
    url: `${ORIGIN}/works?search=attention+is+all+you+need&per_page=3&select=id%2Cdoi%2Cdisplay_name%2Cpublication_year%2Ccited_by_count%2Cauthorships`,
    key: "real",
  },
  {
    name: "search-works-no-result",
    operation: "search-works",
    input: { filter: "doi:10.0000/there-is-no-such-doi" },
    url: `${ORIGIN}/works?filter=doi%3A10.0000%2Fthere-is-no-such-doi`,
    key: "real",
  },
  {
    name: "search-works-invalid-filter",
    operation: "search-works",
    input: { filter: "no_such_field:3" },
    url: `${ORIGIN}/works?filter=no_such_field%3A3`,
    key: "real",
  },
  {
    name: "search-works-invalid-key",
    operation: "search-works",
    input: { search: "attention is all you need", per_page: 3 },
    url: `${ORIGIN}/works?search=attention+is+all+you+need&per_page=3`,
    key: "invalid",
  },
  {
    name: "work",
    operation: "work",
    input: {
      id: "W2741809807",
      select: "id,doi,display_name,publication_year,cited_by_count,authorships",
    },
    url: `${ORIGIN}/works/W2741809807?select=id%2Cdoi%2Cdisplay_name%2Cpublication_year%2Ccited_by_count%2Cauthorships`,
    key: "real",
  },
  {
    name: "search-authors",
    operation: "search-authors",
    input: {
      search: AUTHOR.value,
      per_page: 3,
      select: "id,orcid,display_name,works_count,cited_by_count,summary_stats",
    },
    url: `${ORIGIN}/authors?search=${encodeURIComponent(AUTHOR.value).replaceAll("%20", "+")}&per_page=3&select=id%2Corcid%2Cdisplay_name%2Cworks_count%2Ccited_by_count%2Csummary_stats`,
    key: "real",
  },
  {
    name: "author",
    operation: "author",
    input: {
      id: "orcid:0000-0000-0000-0001",
      select: "id,orcid,display_name,works_count,cited_by_count,summary_stats",
    },
    url: `${ORIGIN}/authors/orcid%3A0000-0000-0000-0001?select=id%2Corcid%2Cdisplay_name%2Cworks_count%2Ccited_by_count%2Csummary_stats`,
    key: "real",
  },
  {
    name: "search-institutions",
    operation: "search-institutions",
    input: {
      filter: "country_code:CH,type:education",
      sort: "works_count:desc",
      per_page: 3,
      select: "id,ror,display_name,country_code,works_count",
    },
    url: `${ORIGIN}/institutions?filter=country_code%3ACH%2Ctype%3Aeducation&sort=works_count%3Adesc&per_page=3&select=id%2Cror%2Cdisplay_name%2Ccountry_code%2Cworks_count`,
    key: "real",
  },
  {
    name: "search-sources",
    operation: "search-sources",
    input: {
      search: "nature",
      per_page: 3,
      select: "id,display_name,type,works_count",
    },
    url: `${ORIGIN}/sources?search=nature&per_page=3&select=id%2Cdisplay_name%2Ctype%2Cworks_count`,
    key: "real",
  },
  {
    name: "search-topics",
    operation: "search-topics",
    input: {
      search: "diabetes",
      per_page: 3,
      select: "id,display_name,subfield,field,domain",
    },
    url: `${ORIGIN}/topics?search=diabetes&per_page=3&select=id%2Cdisplay_name%2Csubfield%2Cfield%2Cdomain`,
    key: "real",
  },
  {
    name: "search-countries",
    operation: "search-countries",
    input: { search: "switzerland", per_page: 2 },
    url: `${ORIGIN}/countries?search=switzerland&per_page=2`,
    key: "real",
  },
  {
    name: "group-by-type",
    operation: "search-works",
    input: { group_by: "type" },
    url: `${ORIGIN}/works?group_by=type`,
    key: "real",
  },
  {
    name: "entity-institution",
    operation: "entity",
    input: {
      entity: "institutions",
      id: "I63966007",
      select: "id,ror,display_name,country_code,works_count",
    },
    url: `${ORIGIN}/institutions/I63966007?select=id%2Cror%2Cdisplay_name%2Ccountry_code%2Cworks_count`,
    key: "real",
  },
  {
    name: "entity-country",
    operation: "entity",
    input: {
      entity: "countries",
      id: "US",
      select: "id,display_name,country_code",
    },
    url: `${ORIGIN}/countries/US?select=id%2Cdisplay_name%2Ccountry_code`,
    key: "real",
  },
  {
    name: "autocomplete",
    operation: "autocomplete",
    input: { entity: "institutions", q: "flori" },
    url: `${ORIGIN}/autocomplete/institutions?q=flori`,
    key: "real",
  },
  {
    name: "autocomplete-no-result",
    operation: "autocomplete",
    input: { entity: "authors", q: "zzqxjkvnoplace12345" },
    url: `${ORIGIN}/autocomplete/authors?q=zzqxjkvnoplace12345`,
    key: "real",
  },
  {
    name: "tag-text",
    operation: "tag-text",
    input: { title: "type 1 diabetes research for children" },
    url: `${ORIGIN}/text?title=type+1+diabetes+research+for+children`,
    key: "real",
  },
];

/** Every list cut to its first entries, at any depth. */
function cut(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [name, cut(entry)]),
    );
  return value;
}

async function record(recording: Recording) {
  const secret = recording.key === "invalid" ? INVALID : real;
  const response = await fetch(recording.url, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...(secret === undefined ? {} : { authorization: `Bearer ${secret}` }),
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
  const entries: [string, unknown][] =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? Object.entries(body)
      : [];
  // How long each cut list was, so that what a request returned is not lost with the entries.
  const lengths = Object.fromEntries(
    entries.flatMap(([name, value]) =>
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  );
  // What OpenAlex says to a request with no key, which is not part of the answer.
  if (typeof body === "object" && body !== null && "meta" in body) {
    const { notice: _notice, ...rest } = (
      body as { meta: Record<string, unknown> }
    ).meta;
    (body as { meta: unknown }).meta = rest;
  }
  return {
    operation: `openalex/${recording.operation}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: recording.input,
    request: { method: "GET", url: recording.url },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  const fixture = await record(recording);
  const expected =
    recording.name.endsWith("-no-result") ||
    recording.name.endsWith("-invalid-key") ||
    recording.name.endsWith("-invalid-filter");
  if (
    fixture.response.status >= 500 ||
    (!expected && fixture.response.status !== 200)
  ) {
    console.error(
      `${recording.name}: OpenAlex answered ${fixture.response.status}; nothing was written.`,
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
  console.log(`${name}: status ${fixture.response.status}`);

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
