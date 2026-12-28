import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, textOf } from "../serve";
import searchRegulationsFixture from "./fixtures/search-regulations.json" with {
  type: "json",
};
import { logo } from "./logo";

// Electronic Code of Federal Regulations (eCFR, ecfr.gov) serves up-to-date US federal codified
// regulations across all 50 CFR titles. Public, free, and requires no API key (`anonymous`).

const ORIGIN = "https://www.ecfr.gov";

function stripHtml(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const cleaned = raw
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length === 0 ? undefined : cleaned;
}

const searchRegulations: OperationDefinition = {
  name: "search-regulations",
  meta: {
    summary: "Search the US Electronic Code of Federal Regulations (eCFR)",
    description:
      "Searches `www.ecfr.gov/api/search/v1/results` across all codified US federal regulatory titles, returning CFR citations, section headings, hierarchy, and excerpts.",
  },
  examples: [{ input: { query: { query: "sanctions", per_page: 3 } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      query: { type: "string", minLength: 1 },
      per_page: { type: "integer", minimum: 1, maximum: 100 },
      page: { type: "integer", minimum: 1 },
    },
  }),
  output: {
    type: "object",
    properties: {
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
    path: "/api/search/v1/results",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "legal.statutes.search",
    input: (asked) => ({
      query: {
        query: String(asked.query),
        per_page: typeof asked.limit === "number" ? asked.limit : 10,
      },
    }),
    output: ({ response }) => ({
      statutes: entries(
        at(response.body, "results"),
        (item) => {
          const titleNum = textOf(at(item, "hierarchy", "title"));
          const section =
            textOf(at(item, "hierarchy", "section")) ??
            textOf(at(item, "hierarchy", "part"));
          const citation =
            titleNum !== undefined && section !== undefined
              ? `${titleNum} CFR ${section}`
              : (textOf(at(item, "headings", "section")) ??
                textOf(at(item, "headings", "part")));
          const title =
            stripHtml(textOf(at(item, "headings", "section"))) ??
            stripHtml(textOf(at(item, "headings", "part"))) ??
            stripHtml(textOf(at(item, "headings", "title")));
          const startsOn = textOf(at(item, "starts_on"));
          const year =
            startsOn !== undefined && /^[0-9]{4}/.test(startsOn)
              ? Number(startsOn.slice(0, 4))
              : undefined;
          return {
            citation,
            title,
            jurisdiction: "US Federal",
            corpus: "eCFR",
            ...(year === undefined ? {} : { year }),
            excerpt: stripHtml(textOf(at(item, "full_text_excerpt"))),
          };
        },
        ["citation", "title"],
      ),
    }),
  },
};

export const ecfr: ProviderDefinition = {
  name: "ecfr",
  hosts: [ORIGIN],
  meta: {
    title: "eCFR (Code of Federal Regulations)",
    topics: ["papers"],
    kind: "data",
    logo,
    summary:
      "Official Electronic Code of Federal Regulations: full-text search across all codified US federal rules and CFR sections.",
    homepage: "https://www.ecfr.gov/",
    documentation: "https://www.ecfr.gov/developers/documentation/api/v1",
    ask: [
      {
        say: "Search codified US federal regulations in eCFR regarding sanctions.",
        operation: "search-regulations",
        sample: sampleOf(searchRegulationsFixture, ["results"]),
        reply:
          "eCFR returned codified CFR sections matching `sanctions` with official citations, headings, and text excerpts.",
      },
    ],
  },
  operations: [searchRegulations],
};
