import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { entries, listOf, textOf, wholeOf } from "../serve";
import { logo } from "./logo";

// CourtListener (Free Law Project) provides REST API v4 access to millions of US federal and state
// judicial opinions and dockets (`www.courtlistener.com/api/rest/v4/search/`). Requires a free API
// token passed as `Authorization: Token {key}`.

const ORIGIN = "https://www.courtlistener.com";

function cleanSnippet(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const cleaned = text
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

const searchOpinions: OperationDefinition = {
  name: "search-opinions",
  meta: {
    summary: "Search US federal and state court opinions via CourtListener v4",
    description:
      "Searches CourtListener judicial opinions (`q`, `type=o`, optional `court`, `filed_after`, `filed_before`, `order_by`). Returns case name, court, filing date, docket number, judge, citations, citation count, canonical CourtListener URL, and opinion snippet.",
  },
  examples: [{ input: { query: { q: "copyright", type: "o" } } }],
  effect: "read",
  usage: {
    meters: {
      requests: {
        estimate: () => 1,
        count: ({ response }) =>
          response.status >= 200 && response.status < 300 ? 1 : 0,
      },
    },
  },
  input: parameters({
    query: {
      q: { type: "string", minLength: 1 },
      type: { type: "string", enum: ["o", "r", "p", "oa"] },
      court: { type: "string", minLength: 1 },
      filed_after: { type: "string", minLength: 4 },
      filed_before: { type: "string", minLength: 4 },
      order_by: { type: "string", minLength: 1 },
      cursor: { type: "string", minLength: 1 },
    },
    required: ["q"],
  }),
  output: {
    type: "object",
    properties: {
      count: { type: "integer" },
      results: { type: "array" },
    },
    required: ["results"],
  },
  noResult: {
    when: ({ response }) => {
      const results = at(response.body, "results");
      return (
        response.status === 200 &&
        Array.isArray(results) &&
        results.length === 0
      );
    },
  },
  request: {
    method: "GET",
    path: "/api/rest/v4/search/",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "legal.cases.search",
    input: (asked) => ({
      query: {
        q: String(asked.query),
        type: "o",
        court: typeof asked.court === "string" ? asked.court : undefined,
        filed_after:
          typeof asked.filed_after === "string" ? asked.filed_after : undefined,
        filed_before:
          typeof asked.filed_before === "string"
            ? asked.filed_before
            : undefined,
      },
    }),
    output: ({ response }) => {
      const totalCount = wholeOf(at(response.body, "count"));
      return {
        ...(totalCount === undefined ? {} : { total_count: totalCount }),
        cases: entries(
          at(response.body, "results"),
          (item) => {
            const relUrl = textOf(at(item, "absolute_url"));
            const url =
              relUrl !== undefined
                ? relUrl.startsWith("http")
                  ? relUrl
                  : `${ORIGIN}${relUrl}`
                : undefined;
            const citations = listOf(at(item, "citation"))
              .map((c) => textOf(c))
              .filter((c): c is string => c !== undefined);
            const firstOpinion = listOf(at(item, "opinions"))[0];
            const snippet = cleanSnippet(textOf(at(firstOpinion, "snippet")));
            return {
              case_name:
                textOf(at(item, "caseName")) ??
                textOf(at(item, "caseNameFull")),
              url,
              court: textOf(at(item, "court")),
              court_id: textOf(at(item, "court_id")),
              date_filed: textOf(at(item, "dateFiled")),
              docket_number: textOf(at(item, "docketNumber")),
              judge: textOf(at(item, "judge")),
              ...(citations.length === 0 ? {} : { citations }),
              cite_count: wholeOf(at(item, "citeCount")),
              ...(snippet === undefined ? {} : { snippet }),
            };
          },
          ["case_name", "url"],
        ),
      };
    },
  },
};

export const courtlistener: ProviderDefinition = {
  name: "courtlistener",
  meta: {
    title: "CourtListener",
    topics: ["papers"],
    kind: "data",
    logo,
    summary:
      "Free Law Project US federal and state judicial opinions, citations, judges, and court dockets.",
    homepage: "https://www.courtlistener.com",
    documentation: "https://www.courtlistener.com/help/api/rest/",
    ask: [
      {
        say: "Search US court opinions mentioning copyright.",
        operation: "search-opinions",
      },
    ],
    keySource: {
      url: "https://www.courtlistener.com/profile/api/",
      steps: [
        "Sign in to CourtListener and open Profile -> Account -> API.",
        "Copy your personal REST API token.",
      ],
    },
  },
  hosts: [ORIGIN],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Token {key}" }],
  },
  failure: ({ response }) =>
    response.status === 429 ? "rate_limited" : undefined,
  operations: [searchOpinions],
};
