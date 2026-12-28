import {
  at,
  decline,
  filled,
  type Json,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { listOf, type Serves, serving, textOf, wholeOf } from "../serve";
import { generated } from "./generated";
import { logo } from "./logo";

// Ahrefs is a database of the web's links and search: the backlinks and referring domains of a
// site, the keywords it ranks for and what they are worth, a keyword's volume and difficulty, who
// ranks on a results page, a site's traffic, and how often AI assistants mention a brand. It is
// served only by a team's own connection: there is no `usage` yet, so nothing of it is metered or
// sold. Ahrefs counts every report in API units of the team's plan, at least 50 for a report.
//
// The operations are Ahrefs' own OpenAPI document (see generate.ts), read as a team's import of it
// is: each operation takes the document's parameters under their own names, and `select` names the
// columns of a report, which is also what its cost depends on. The reports of each of its tools
// are here, and so are the account's own projects, keyword lists and Brand Radar prompts and
// reports, and the posts of its Social Media tool, which are changed by writes.
//
// Written from the document: nothing here has been checked against Ahrefs with a key. A key that
// Ahrefs does not know, or that has expired, is HTTP 401, which the engine reads as a refused
// credential by default. 403 is a plan that has no access to the report, or whose units are spent,
// and is not the connection's to mend, so it is the provider's rejection.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

/** The links as a capability tells them, from rows that have these columns. */
const BACKLINK_COLUMNS = "url_from,url_to,anchor,first_seen,is_dofollow";

const BACKLINKS: Record<string, Serves> = {
  "site-explorer.all-backlinks": {
    capability: {
      name: "seo.backlinks.list",
      input: (asked) => ({
        query: {
          select: BACKLINK_COLUMNS,
          target: asked.target,
          limit: asked.limit ?? 50,
        },
      }),
      output: ({ response }) => ({
        backlinks: listOf(at(response.body, "backlinks")).flatMap((one) => {
          const source = textOf(at(one, "url_from"));
          const target = textOf(at(one, "url_to"));
          return source === undefined || target === undefined
            ? []
            : [
                {
                  source_url: source,
                  target_url: target,
                  anchor: textOf(at(one, "anchor")),
                  first_seen: textOf(at(one, "first_seen")),
                  dofollow:
                    typeof at(one, "is_dofollow") === "boolean"
                      ? at(one, "is_dofollow")
                      : undefined,
                },
              ];
        }),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 && !filled(at(response.body, "backlinks")),
    },
  },
  "site-explorer.refdomains": {
    capability: {
      name: "seo.backlinks.domains",
      input: (asked) => ({
        query: {
          select: "domain,links_to_target,first_seen",
          target: asked.target,
          order_by: "links_to_target:desc",
          limit: asked.limit ?? 50,
        },
      }),
      output: ({ response }) => ({
        domains: listOf(at(response.body, "refdomains")).flatMap((one) => {
          const domain = textOf(at(one, "domain"));
          return domain === undefined
            ? []
            : [
                {
                  domain,
                  backlinks: wholeOf(at(one, "links_to_target")),
                  first_seen: textOf(at(one, "first_seen")),
                },
              ];
        }),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 && !filled(at(response.body, "refdomains")),
    },
  },
};

// What the volumes and the ideas of keywords are to a capability. Ahrefs counts the searches of a
// country, in any language, so a question that names a language is one it cannot answer as it was
// asked, and it takes its keywords as a list with commas, so a keyword that has one cannot be
// told. Its volume is its own estimate and not Google Ads', and its list of keywords is of the
// terms that contain the seeds.
const keywordsOf = (asked: Readonly<Record<string, unknown>>): string[] =>
  Array.isArray(asked.keywords) ? asked.keywords.map(String) : [];

/** Why a question about keywords is not one Ahrefs answers, if it is not. */
function refusal(asked: Readonly<Record<string, unknown>>) {
  if (asked.language !== undefined)
    return decline("counts a country's searches, in any language", "language");
  if (keywordsOf(asked).some((one) => one.includes(",")))
    return decline("takes its keywords with commas between them", "keywords");
  return undefined;
}

const volumes = (body: Json) =>
  listOf(at(body, "keywords")).flatMap((one) => {
    const keyword = textOf(at(one, "keyword"));
    return keyword === undefined
      ? []
      : [{ keyword, search_volume: wholeOf(at(one, "volume")) }];
  });

const SERVES: Record<string, Serves> = {
  ...BACKLINKS,
  "keywords-explorer.overview": {
    capability: {
      name: "google.keywords.volume",
      input: (asked) =>
        refusal(asked) ?? {
          query: {
            select: "keyword,volume",
            keywords: keywordsOf(asked).join(","),
            country: asked.country,
          },
        },
      output: ({ response }) => ({ keywords: volumes(response.body) }),
    },
    // Every keyword is answered, with a null volume for the ones it has none for.
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        !listOf(at(response.body, "keywords")).some(
          (one) => typeof at(one, "volume") === "number",
        ),
    },
  },
  "keywords-explorer.matching-terms": {
    capability: {
      name: "google.keywords.ideas",
      input: (asked) =>
        refusal(asked) ?? {
          query: {
            select: "keyword,volume",
            keywords: keywordsOf(asked).join(","),
            country: asked.country,
            order_by: "volume:desc",
            limit: asked.limit ?? 100,
          },
        },
      output: ({ response }) => ({ keywords: volumes(response.body) }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 && !filled(at(response.body, "keywords")),
    },
  },
};

export const ahrefs: ProviderDefinition = {
  name: "ahrefs",
  meta: {
    title: "Ahrefs",
    topics: ["seo"],
    kind: "data",
    logo,
    summary:
      "SEO data: backlinks, referring domains, organic keywords and traffic, keyword research, rank tracking, site audits and AI-search mentions.",
    homepage: "https://ahrefs.com",
    documentation: "https://docs.ahrefs.com",
    ask: [
      {
        say: "Which sites link to our competitor's pricing page?",
        operation: "site-explorer.all-backlinks",
      },
      {
        say: "What is the monthly search volume and difficulty of these 50 keywords?",
        operation: "keywords-explorer.overview",
      },
      {
        say: "How often do AI assistants mention our brand compared with our rivals?",
        operation: "brand-radar.sov-overview.post",
      },
    ],
    limits: [
      "Every report takes API units from the team's own plan, at least 50 for a report, and more for more rows and columns; the Rank Tracker, Management and Public reports are free.",
      "The units are the workspace's: a key's own limit is set where the key is made, and a plan with no units left is refused with 403.",
      "It also changes the account's projects, keyword lists, Brand Radar prompts and reports and scheduled social posts; a project that is deleted loses its history.",
      "Money is in US cents, and a report returns the columns of its `select` and no more.",
    ],
    keySource: {
      url: "https://app.ahrefs.com/account/api-keys",
      steps: [
        "Open Account settings, then API keys. Only a workspace owner or admin can.",
        "Create a key and give it an expiration date.",
        "Copy the key. It stops working if the member who made it leaves the workspace.",
      ],
    },
  },
  hosts: ["https://api.ahrefs.com/v3"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: serving(operationsOf(generated), SERVES),
};
