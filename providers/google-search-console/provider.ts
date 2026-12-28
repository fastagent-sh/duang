import {
  at,
  filled,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf, parameters } from "../input";
import { logo } from "./logo";

// Google Search Console: how a team's own sites do in Google Search. It is the team's own account,
// reached by a member approving it at Google, so it is served only by the team's connection and
// is never priced or routed.
//
// Every method of the Search Console API, written from Google's reference
// (developers.google.com/webmaster-tools), not yet from recorded responses: record.ts records them
// with an access token, and until it is run nothing here has been checked against Google. All but
// URL inspection are on www.googleapis.com, and URL inspection is only on
// searchconsole.googleapis.com.

// The one scope a connection asks for. Reads take `webmasters.readonly` too, but adding, removing
// and submitting take `webmasters`, which covers reading, and Google names only what it granted:
// a connection that asked for both would be told it has `webmasters` alone.
const MANAGE = "https://www.googleapis.com/auth/webmasters";
const DATE = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" } as const;
const SITE_URL = {
  type: "string",
  minLength: 1,
  description:
    "The property as Search Console names it: `https://www.example.com/` for a URL-prefix property (with the trailing slash), or `sc-domain:example.com` for a domain property. `google-search-console/sites` lists them.",
} as const;
const SITEMAP_URL = {
  type: "string",
  minLength: 1,
  description:
    "The sitemap's own address, such as `https://www.example.com/sitemap.xml`. `google-search-console/sitemaps` lists those of a property.",
} as const;
const SITE_ONLY = parameters({ path: { siteUrl: SITE_URL } });
const SITE_AND_SITEMAP = parameters({
  path: { siteUrl: SITE_URL, feedpath: SITEMAP_URL },
});
/** A property, as Google describes one. */
const SITE_ENTRY = {
  type: "object",
  properties: {
    siteUrl: { type: "string" },
    permissionLevel: { type: "string" },
  },
  required: ["siteUrl", "permissionLevel"],
} as const;
// Only the address is promised: Google's reference gives the counts as `long`, which its JSON
// writes as strings, and nothing has been recorded to say which.
const SITEMAP = {
  type: "object",
  properties: {
    path: { type: "string" },
    isPending: { type: "boolean" },
    isSitemapsIndex: { type: "boolean" },
    type: { type: "string" },
  },
  required: ["path"],
} as const;

const DIMENSIONS = [
  "date",
  "hour",
  "query",
  "page",
  "country",
  "device",
  "searchAppearance",
] as const;

const sites: OperationDefinition = {
  name: "sites",
  meta: {
    summary: "The Search Console properties the connected account can see.",
    description:
      "Lists each property's `siteUrl`, which the other operations take, and the account's `permissionLevel` on it. An account with no properties has no `siteEntry`.",
  },
  examples: [{ input: {} }],
  effect: "read",
  scopes: [MANAGE],
  output: {
    type: "object",
    properties: {
      siteEntry: { type: "array", items: SITE_ENTRY },
    },
  },
  request: { method: "GET", path: "/sites" },
};

const searchAnalytics: OperationDefinition = {
  name: "search-analytics",
  meta: {
    summary:
      "Clicks, impressions, CTR and position of a site in Google Search, grouped as asked.",
    description:
      "Search performance of one property between two dates (inclusive, in Pacific time), grouped by `dimensions` such as `query`, `page`, `country`, `device` or `date`. Each row has the dimension values in `keys`, in the order asked, and `clicks`, `impressions`, `ctr` (0 to 1) and `position`. Rows are sorted by clicks, or by date when grouped by date. `dimensionFilterGroups` narrows the rows, for example to queries that contain a word: `[{ filters: [{ dimension: 'query', operator: 'contains', expression: 'shoes' }] }]`. The `next_page` of the answer is the request for the next page.",
    notes: [
      "Data of the last two or three days is not final unless `dataState` is `all`.",
      "Google returns the top rows, not necessarily all of them.",
    ],
  },
  examples: [
    {
      input: {
        path: { siteUrl: "sc-domain:example.com" },
        body: {
          startDate: "2026-10-01",
          endDate: "2026-10-28",
          dimensions: ["query"],
          rowLimit: 25,
        },
      },
    },
    {
      input: {
        path: { siteUrl: "https://www.example.com/" },
        body: {
          startDate: "2026-10-01",
          endDate: "2026-10-28",
          dimensions: ["page", "device"],
          dimensionFilterGroups: [
            {
              filters: [
                { dimension: "country", operator: "equals", expression: "usa" },
              ],
            },
          ],
        },
      },
    },
  ],
  effect: "read",
  scopes: [MANAGE],
  input: parameters({
    path: { siteUrl: SITE_URL },
    body: {
      type: "object",
      properties: {
        startDate: DATE,
        endDate: DATE,
        dimensions: {
          type: "array",
          items: { enum: [...DIMENSIONS] },
          uniqueItems: true,
        },
        type: {
          enum: ["web", "image", "video", "news", "discover", "googleNews"],
        },
        dimensionFilterGroups: {
          type: "array",
          items: {
            type: "object",
            properties: {
              groupType: { enum: ["and"] },
              filters: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    dimension: {
                      enum: [
                        "query",
                        "page",
                        "country",
                        "device",
                        "searchAppearance",
                      ],
                    },
                    operator: {
                      enum: [
                        "equals",
                        "notEquals",
                        "contains",
                        "notContains",
                        "includingRegex",
                        "excludingRegex",
                      ],
                    },
                    expression: { type: "string", maxLength: 4096 },
                  },
                  required: ["dimension", "expression"],
                  additionalProperties: false,
                },
              },
            },
            required: ["filters"],
            additionalProperties: false,
          },
        },
        aggregationType: {
          enum: ["auto", "byPage", "byProperty", "byNewsShowcasePanel"],
        },
        rowLimit: { type: "integer", minimum: 1, maximum: 25000 },
        startRow: { type: "integer", minimum: 0 },
        dataState: { enum: ["final", "all", "hourly_all"] },
      },
    },
  }),
  // Google leaves `rows` out when nothing matched, and a query is free.
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "rows")),
  },
  // A full page may have another after it; one with fewer rows than were asked for is the last.
  pagination: {
    next: ({ input, response }) => {
      const body = bodyOf(input);
      const limit = typeof body.rowLimit === "number" ? body.rowLimit : 1000;
      const start = typeof body.startRow === "number" ? body.startRow : 0;
      const rows = at(response.body, "rows");
      return Array.isArray(rows) && rows.length === limit
        ? { body: { ...body, startRow: start + limit } }
        : null;
    },
  },
  output: {
    type: "object",
    properties: {
      rows: {
        type: "array",
        items: {
          type: "object",
          properties: {
            keys: { type: "array", items: { type: "string" } },
            clicks: { type: "number" },
            impressions: { type: "number" },
            ctr: { type: "number" },
            position: { type: "number" },
          },
          required: ["clicks", "impressions", "ctr", "position"],
        },
      },
      responseAggregationType: { type: "string" },
    },
  },
  request: {
    method: "POST",
    path: "/sites/{siteUrl}/searchAnalytics/query",
  },
};

const urlInspection: OperationDefinition = {
  name: "url-inspection",
  meta: {
    summary: "Whether Google has indexed a URL of a site, and why or why not.",
    description:
      "The index status of the version of a URL that is in Google's index: whether it is indexed, when it was last crawled, its canonical, mobile usability and rich results. It cannot test the live page. The URL must be under the property given in `siteUrl`.",
  },
  examples: [
    {
      input: {
        body: {
          inspectionUrl: "https://www.example.com/pricing",
          siteUrl: "https://www.example.com/",
        },
      },
    },
  ],
  effect: "read",
  scopes: [MANAGE],
  input: parameters({
    body: {
      type: "object",
      properties: {
        inspectionUrl: { type: "string", minLength: 1 },
        siteUrl: SITE_URL,
        languageCode: {
          type: "string",
          minLength: 2,
          description:
            "The language of the issue messages, as a BCP-47 tag such as `en-US`, which is the default.",
        },
      },
      required: ["inspectionUrl", "siteUrl"],
    },
  }),
  output: {
    type: "object",
    properties: { inspectionResult: { type: "object" } },
    required: ["inspectionResult"],
  },
  request: {
    baseUrl: "https://searchconsole.googleapis.com/v1",
    method: "POST",
    path: "/urlInspection/index:inspect",
  },
};

const site: OperationDefinition = {
  name: "site",
  meta: {
    summary: "One Search Console property, and the account's permission on it.",
    description:
      "The account's `permissionLevel` on one property: `siteOwner`, `siteFullUser`, `siteRestrictedUser`, or `siteUnverifiedUser` for a property that was added but whose ownership is not verified, which has no data.",
  },
  examples: [{ input: { path: { siteUrl: "sc-domain:example.com" } } }],
  effect: "read",
  scopes: [MANAGE],
  input: SITE_ONLY,
  output: SITE_ENTRY,
  request: { method: "GET", path: "/sites/{siteUrl}" },
};

const addSite: OperationDefinition = {
  name: "add-site",
  meta: {
    summary: "Adds a property to the connected account's Search Console.",
    description:
      "Adds a URL-prefix property (`https://www.example.com/`) or a domain property (`sc-domain:example.com`). It is added unverified: it has no data until its ownership is verified, which is done in Search Console, not here. `google-search-console/site` tells whether it is. Google answers with no content.",
  },
  examples: [{ input: { path: { siteUrl: "https://www.example.com/" } } }],
  effect: "write",
  scopes: [MANAGE],
  input: SITE_ONLY,
  request: { method: "PUT", path: "/sites/{siteUrl}" },
};

const removeSite: OperationDefinition = {
  name: "remove-site",
  meta: {
    summary: "Removes a property from the connected account's Search Console.",
    description:
      "Removes one property from the properties of the connected account. Only what this account can see changes: the site itself, its data and the property's other users are not affected. Google answers with no content.",
  },
  examples: [{ input: { path: { siteUrl: "https://www.example.com/" } } }],
  effect: "write",
  scopes: [MANAGE],
  input: SITE_ONLY,
  request: {
    method: "DELETE",
    path: "/sites/{siteUrl}",
  },
};

const sitemaps: OperationDefinition = {
  name: "sitemaps",
  meta: {
    summary:
      "The sitemaps submitted for a property, with their errors and warnings.",
    description:
      "Each sitemap submitted for a property: its `path`, when it was last submitted and downloaded, whether it is still pending or is an index of sitemaps, how many `errors` and `warnings` Google found in it, and in `contents` how many URLs of each type it lists. With `sitemapIndex`, the sitemaps of that index instead. A property with no sitemaps has no `sitemap`.",
  },
  examples: [
    { input: { path: { siteUrl: "sc-domain:example.com" } } },
    {
      input: {
        path: { siteUrl: "https://www.example.com/" },
        query: { sitemapIndex: "https://www.example.com/sitemap_index.xml" },
      },
    },
  ],
  effect: "read",
  scopes: [MANAGE],
  input: parameters({
    path: { siteUrl: SITE_URL },
    query: {
      sitemapIndex: {
        type: "string",
        minLength: 1,
        description:
          "The address of a sitemap index, to list the sitemaps in it.",
      },
    },
  }),
  output: {
    type: "object",
    properties: { sitemap: { type: "array", items: SITEMAP } },
  },
  request: {
    method: "GET",
    path: "/sites/{siteUrl}/sitemaps",
  },
};

const sitemap: OperationDefinition = {
  name: "sitemap",
  meta: {
    summary: "One sitemap of a property, with its errors and warnings.",
    description:
      "What `google-search-console/sitemaps` says of each sitemap, for one: when it was last submitted and downloaded, whether it is pending, its `errors` and `warnings`, and how many URLs of each type it lists.",
  },
  examples: [
    {
      input: {
        path: {
          siteUrl: "https://www.example.com/",
          feedpath: "https://www.example.com/sitemap.xml",
        },
      },
    },
  ],
  effect: "read",
  scopes: [MANAGE],
  input: SITE_AND_SITEMAP,
  output: SITEMAP,
  request: {
    method: "GET",
    path: "/sites/{siteUrl}/sitemaps/{feedpath}",
  },
};

const submitSitemap: OperationDefinition = {
  name: "submit-sitemap",
  meta: {
    summary: "Submits a sitemap of a property to Google.",
    description:
      "Tells Google where a property's sitemap is, so that it reads it. Submitting one again asks Google to read it again. Google answers with no content, and reads the sitemap later: `google-search-console/sitemap` says when it did and what it found.",
  },
  examples: [
    {
      input: {
        path: {
          siteUrl: "https://www.example.com/",
          feedpath: "https://www.example.com/sitemap.xml",
        },
      },
    },
  ],
  effect: "write",
  scopes: [MANAGE],
  input: SITE_AND_SITEMAP,
  request: {
    method: "PUT",
    path: "/sites/{siteUrl}/sitemaps/{feedpath}",
  },
};

const deleteSitemap: OperationDefinition = {
  name: "delete-sitemap",
  meta: {
    summary: "Removes a sitemap from a property in Search Console.",
    description:
      "Removes a submitted sitemap from the property's sitemaps in Search Console. The file on the site is not touched. Google answers with no content.",
  },
  examples: [
    {
      input: {
        path: {
          siteUrl: "https://www.example.com/",
          feedpath: "https://www.example.com/sitemap.xml",
        },
      },
    },
  ],
  effect: "write",
  scopes: [MANAGE],
  input: SITE_AND_SITEMAP,
  request: {
    method: "DELETE",
    path: "/sites/{siteUrl}/sitemaps/{feedpath}",
  },
};

export const googleSearchConsole: ProviderDefinition = {
  name: "google-search-console",
  meta: {
    title: "Google Search Console",
    topics: ["seo"],
    kind: "app",
    logo,
    summary:
      "How a team's own sites do in Google Search, and their properties and sitemaps in Search Console.",
    homepage: "https://search.google.com/search-console",
    ask: [
      {
        say: "Which queries brought the most clicks to our site in the last 28 days?",
        operation: "search-analytics",
        sample: {
          input: {
            path: { siteUrl: "sc-domain:example.com" },
            body: {
              startDate: "2026-10-14",
              endDate: "2026-11-10",
              dimensions: ["query"],
              rowLimit: 3,
            },
          },
          body: {
            rows: [
              {
                keys: ["example product"],
                clicks: 812,
                impressions: 10440,
                ctr: 0.0778,
                position: 2.4,
              },
              {
                keys: ["example pricing"],
                clicks: 455,
                impressions: 6900,
                ctr: 0.0659,
                position: 3.1,
              },
              {
                keys: ["how to use example"],
                clicks: 301,
                impressions: 9200,
                ctr: 0.0327,
                position: 5.8,
              },
            ],
            responseAggregationType: "byProperty",
          },
        },
        reply:
          "## Top queries, 14 Oct to 10 Nov\n\n| Query | Clicks | Impressions | CTR | Average position |\n|---|---|---|---|---|\n| **example product** | 812 | 10,440 | 7.8% | 2.4 |\n| **example pricing** | 455 | 6,900 | 6.6% | 3.1 |\n| **how to use example** | 301 | 9,200 | 3.3% | 5.8 |\n\n“example product” brings the most clicks. “how to use example” gets nearly as many impressions as it, but far fewer clicks and ranks lower, around position 6, so a better title and description could win clicks there.\n\nWant me to look at the page that ranks for it?",
      },
      {
        say: "Has Google indexed https://example.com/pricing? If not, why?",
        operation: "url-inspection",
        sample: {
          input: {
            body: {
              inspectionUrl: "https://example.com/pricing",
              siteUrl: "sc-domain:example.com",
            },
          },
          body: {
            inspectionResult: {
              indexStatusResult: {
                verdict: "PASS",
                coverageState: "Submitted and indexed",
                robotsTxtState: "ALLOWED",
                indexingState: "INDEXING_ALLOWED",
                lastCrawlTime: "2026-11-08T03:12:44Z",
                pageFetchState: "SUCCESSFUL",
                googleCanonical: "https://example.com/pricing",
                userCanonical: "https://example.com/pricing",
                crawledAs: "MOBILE",
              },
            },
          },
        },
        reply:
          "## https://example.com/pricing\n\n**Yes, it is indexed.**\n\n| Check | Result |\n|---|---|\n| Index status | Submitted and indexed |\n| Last crawled | 8 Nov 2026, as a mobile page |\n| Allowed by robots.txt | Yes |\n| Indexing allowed | Yes |\n| Canonical (Google’s and yours) | https://example.com/pricing |\n\nNothing is wrong with this page. Want me to inspect another URL?",
      },
      {
        say: "Submit our sitemap to Google again.",
        operation: "submit-sitemap",
        sample: {
          input: {
            path: {
              siteUrl: "https://www.example.com/",
              feedpath: "https://www.example.com/sitemap.xml",
            },
          },
          body: null,
        },
        reply:
          "Done. I submitted **https://www.example.com/sitemap.xml** for **www.example.com**.\n\n- Google answers a submission with nothing, so there is no result to show yet\n- It reads the sitemap later, not at once\n\nWant me to check what it found in a while?",
      },
    ],
    limits: [
      "It cannot verify ownership of a site: a property it adds has no data until you verify it in Search Console.",
      "It never touches your site's files: removing a sitemap only removes it from Search Console.",
    ],
    documentation: "https://developers.google.com/webmaster-tools",
  },
  hosts: [
    "https://www.googleapis.com/webmasters/v3",
    "https://searchconsole.googleapis.com/v1",
  ],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    oauth: {
      app: "google",
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      // The email scope in full: Google names what it granted that way, and a connection is
      // checked against what was granted.
      scopes: [
        "openid",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/userinfo.profile",
        MANAGE,
      ],
      // A refresh token comes only with offline access, and only on a consent screen that was
      // shown, which a member who approved before would otherwise skip.
      authorizeParams: { access_type: "offline", prompt: "consent" },
      account: {
        subject: (account) => at(account, "sub"),
        label: (account) => at(account, "email"),
        avatar: (account) => at(account, "picture"),
      },
    },
  },
  // Google answers 403 both when the token lacks a scope and when the account cannot see the
  // site. Only the first is the connection's to mend; the second is a site the caller can change,
  // and must not stop the connection from working for the team's other sites.
  failure: ({ response }) => {
    if (response.status !== 403) return undefined;
    return at(response.body, "error", "details", 0, "reason") ===
      "ACCESS_TOKEN_SCOPE_INSUFFICIENT" ||
      at(response.body, "error", "errors", 0, "reason") ===
        "insufficientPermissions"
      ? "missing_scopes"
      : "provider_rejected";
  },
  operations: [
    sites,
    site,
    addSite,
    removeSite,
    searchAnalytics,
    urlInspection,
    sitemaps,
    sitemap,
    submitSitemap,
    deleteSitemap,
  ],
};
