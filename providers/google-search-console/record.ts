// Records real Search Console responses as fixtures, for the replay check in packages/server/test.
//
//   GOOGLE_ACCESS_TOKEN=... GSC_SITE_URL=sc-domain:example.com GSC_SITEMAP_URL=https://example.com/sitemap.xml \
//     bun providers/google-search-console/record.ts
//
// The token is an access token with the webmasters scope for an account that owns GSC_SITE_URL
// (the OAuth 2.0 Playground gives one), and lasts an hour. GSC_SITEMAP_URL is a sitemap submitted
// for it; without one, reading a sitemap is not recorded.
//
// Adding, removing and submitting change the account, so they are recorded only with
// GSC_RECORD_WRITES=1, and in pairs that undo each other: a sitemap that does not exist is
// submitted and then removed, and a property under GSC_SITE_URL's address is added and then
// removed. A run that stops between the two leaves the first done: remove it in Search Console. It is read from the
// environment, is never written anywhere, and the run refuses to write a fixture that contains it.
// Search Console charges nothing. Request headers are not recorded, and of the response headers
// only the content type is. Long lists are cut to their first few entries (the fixture says how
// long each was); the queries and pages of a real site are cut with them, so check what is kept
// before committing it.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ANALYTICS = "https://www.googleapis.com/webmasters/v3";
const INSPECTION = "https://searchconsole.googleapis.com/v1";
const KEPT_ENTRIES = 3;

const token = process.env.GOOGLE_ACCESS_TOKEN;
const site = process.env.GSC_SITE_URL;
const sitemapUrl = process.env.GSC_SITEMAP_URL;
const writes = process.env.GSC_RECORD_WRITES === "1";
if (token === undefined || token.length < 16 || site === undefined) {
  console.error(
    "Set GOOGLE_ACCESS_TOKEN to an access token with webmasters, and GSC_SITE_URL to a property it owns.",
  );
  process.exit(1);
}
const INVALID = "ya29.an-access-token-google-never-issued-0000";

// Four weeks that end three days ago, which Search Console has final data for.
const day = (daysAgo: number) =>
  new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
const RANGE = { startDate: day(31), endDate: day(3) };
const pageOf = (siteUrl: string) =>
  siteUrl.startsWith("sc-domain:")
    ? `https://${siteUrl.slice("sc-domain:".length)}/`
    : siteUrl;

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly input: Record<string, unknown>;
  readonly method: "GET" | "POST" | "PUT" | "DELETE";
  readonly url: string;
  /** The body sent, which is the input without what goes in the path. */
  readonly body?: Record<string, unknown>;
  /** The real token, or one that Google has never issued. */
  readonly token: "real" | "invalid";
  /** What the real token must be answered with for the recording to be kept. */
  readonly status: number | readonly number[];
}

/** A property and a sitemap, as the path of a request has them. */
const siteOf = (siteUrl: string) =>
  `${ANALYTICS}/sites/${encodeURIComponent(siteUrl)}`;
const sitemapOf = (siteUrl: string, feedpath: string) =>
  `${siteOf(siteUrl)}/sitemaps/${encodeURIComponent(feedpath)}`;
// Google answers a change with no content; which success status it uses is what is recorded.
const CHANGED = [200, 204] as const;
const stamp = Date.now();
const MISSING_SITEMAP = `${pageOf(site)}duang-recording-${stamp}.xml`;
const THROWAWAY_SITE = `${pageOf(site)}duang-recording-${stamp}/`;

const analytics = (
  name: string,
  input: Record<string, unknown>,
  status = 200,
  tokenKind: "real" | "invalid" = "real",
): Recording => {
  const { siteUrl, ...body } = input;
  return {
    name,
    operation: "google-search-console/search-analytics",
    input,
    method: "POST",
    url: `${siteOf(String(siteUrl))}/searchAnalytics/query`,
    body,
    token: tokenKind,
    status,
  };
};

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what Google accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "sites",
    operation: "google-search-console/sites",
    input: {},
    method: "GET",
    url: `${ANALYTICS}/sites`,
    token: "real",
    status: 200,
  },
  analytics("search-analytics", {
    siteUrl: site,
    ...RANGE,
    dimensions: ["query"],
    rowLimit: 3,
  }),
  analytics("search-analytics-no-result", {
    siteUrl: site,
    ...RANGE,
    dimensionFilterGroups: [
      {
        filters: [
          {
            dimension: "query",
            operator: "equals",
            expression: "zxqvbnm kjhgfdsa qwpoeiru 7391846205",
          },
        ],
      },
    ],
  }),
  // A property the account cannot see, which must not be read as the token being refused.
  analytics(
    "search-analytics-forbidden-site",
    { siteUrl: "https://www.google.com/", ...RANGE },
    403,
  ),
  analytics(
    "search-analytics-invalid-token",
    { siteUrl: site, ...RANGE },
    401,
    "invalid",
  ),
  {
    name: "url-inspection",
    operation: "google-search-console/url-inspection",
    input: { inspectionUrl: pageOf(site), siteUrl: site },
    method: "POST",
    url: `${INSPECTION}/urlInspection/index:inspect`,
    body: { inspectionUrl: pageOf(site), siteUrl: site },
    token: "real",
    status: 200,
  },
  {
    name: "site",
    operation: "google-search-console/site",
    input: { siteUrl: site },
    method: "GET",
    url: siteOf(site),
    token: "real",
    status: 200,
  },
  {
    name: "sitemaps",
    operation: "google-search-console/sitemaps",
    input: { siteUrl: site },
    method: "GET",
    url: `${siteOf(site)}/sitemaps`,
    token: "real",
    status: 200,
  },
  ...(sitemapUrl === undefined
    ? []
    : [
        {
          name: "sitemap",
          operation: "google-search-console/sitemap",
          input: { siteUrl: site, feedpath: sitemapUrl },
          method: "GET",
          url: sitemapOf(site, sitemapUrl),
          token: "real",
          status: 200,
        } as const,
      ]),
  {
    name: "sitemap-not-found",
    operation: "google-search-console/sitemap",
    input: { siteUrl: site, feedpath: MISSING_SITEMAP },
    method: "GET",
    url: sitemapOf(site, MISSING_SITEMAP),
    token: "real",
    status: 404,
  },
  ...(writes
    ? ([
        {
          name: "submit-sitemap",
          operation: "google-search-console/submit-sitemap",
          input: { siteUrl: site, feedpath: MISSING_SITEMAP },
          method: "PUT",
          url: sitemapOf(site, MISSING_SITEMAP),
          token: "real",
          status: CHANGED,
        },
        {
          name: "delete-sitemap",
          operation: "google-search-console/delete-sitemap",
          input: { siteUrl: site, feedpath: MISSING_SITEMAP },
          method: "DELETE",
          url: sitemapOf(site, MISSING_SITEMAP),
          token: "real",
          status: CHANGED,
        },
        {
          name: "add-site",
          operation: "google-search-console/add-site",
          input: { siteUrl: THROWAWAY_SITE },
          method: "PUT",
          url: siteOf(THROWAWAY_SITE),
          token: "real",
          status: CHANGED,
        },
        {
          name: "remove-site",
          operation: "google-search-console/remove-site",
          input: { siteUrl: THROWAWAY_SITE },
          method: "DELETE",
          url: siteOf(THROWAWAY_SITE),
          token: "real",
          status: CHANGED,
        },
      ] as const)
    : []),
];

function trimmed(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES);
  return value;
}

async function record(recording: Recording) {
  const response = await fetch(recording.url, {
    method: recording.method,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${recording.token === "real" ? token : INVALID}`,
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
  // No content is recorded as none, which is how duang reads it.
  let body: unknown;
  try {
    body = text === "" ? null : JSON.parse(text);
  } catch {
    body = text;
  }
  const entries: [string, unknown][] =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? Object.entries(body)
      : [];
  const cut =
    entries.length > 0
      ? Object.fromEntries(
          entries.map(([name, value]) => [name, trimmed(value)]),
        )
      : body;
  const lengths = Object.fromEntries(
    entries.flatMap(([name, value]) =>
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  );
  return {
    operation: recording.operation,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: recording.input,
    request: {
      method: recording.method,
      url: recording.url,
      ...(recording.body === undefined ? {} : { body: recording.body }),
    },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut,
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  const fixture = await record(recording);
  const expected: readonly number[] =
    typeof recording.status === "number"
      ? [recording.status]
      : recording.status;
  if (!expected.includes(fixture.response.status)) {
    console.error(
      `${recording.name}: Google answered ${fixture.response.status}, not ${expected.join(" or ")}; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

const files = [...fixtures].map(
  ([name, fixture]) => [name, `${JSON.stringify(fixture, null, 2)}\n`] as const,
);
if (files.some(([, content]) => content.includes(token))) {
  console.error("The token appears in a response; nothing was written.");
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
