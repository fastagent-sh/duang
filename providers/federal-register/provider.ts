import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, textOf } from "../serve";
import searchDocumentsFixture from "./fixtures/search-documents.json" with {
  type: "json",
};
import { logo } from "./logo";

// Federal Register (federalregister.gov) is the official daily journal of the United States
// government: federal rules, proposed rules, executive orders, sanctions notices, and agency
// actions. Its JSON API is public, free, and requires no API key (`anonymous`).

const ORIGIN = "https://www.federalregister.gov";

const searchDocuments: OperationDefinition = {
  name: "search-documents",
  meta: {
    summary: "Search US Federal Register rules, notices, and executive orders",
    description:
      "Searches `www.federalregister.gov/api/v1/documents.json` by full-text term (`conditions[term]`) for official US federal regulations, sanctions rules, agency notices, and presidential documents.",
  },
  examples: [
    { input: { query: { "conditions[term]": "sanctions", per_page: 3 } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      "conditions[term]": { type: "string", minLength: 1 },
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
    path: "/api/v1/documents.json",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "legal.statutes.search",
    input: (asked) => ({
      query: {
        "conditions[term]": String(asked.query),
        per_page: typeof asked.limit === "number" ? asked.limit : 10,
      },
    }),
    output: ({ response }) => ({
      statutes: entries(
        at(response.body, "results"),
        (doc) => {
          const pubDate = textOf(at(doc, "publication_date"));
          const year =
            pubDate !== undefined && /^[0-9]{4}/.test(pubDate)
              ? Number(pubDate.slice(0, 4))
              : undefined;
          const docNum = textOf(at(doc, "document_number"));
          const agency = textOf(at(doc, "agencies", 0, "name"));
          return {
            citation: docNum === undefined ? undefined : `FR ${docNum}`,
            title: textOf(at(doc, "title")),
            jurisdiction: "US Federal",
            corpus: agency ?? textOf(at(doc, "type")) ?? "Federal Register",
            ...(year === undefined ? {} : { year }),
            excerpt: textOf(at(doc, "abstract")),
          };
        },
        ["citation", "title"],
      ),
    }),
  },
};

export const federalRegister: ProviderDefinition = {
  name: "federal-register",
  hosts: [ORIGIN],
  meta: {
    title: "Federal Register",
    topics: ["papers"],
    kind: "data",
    logo,
    summary:
      "Official daily journal of US federal regulations, sanctions rules, agency notices, and executive orders.",
    homepage: "https://www.federalregister.gov/",
    documentation:
      "https://www.federalregister.gov/developers/documentation/api/v1",
    ask: [
      {
        say: "Search US Federal Register rules and notices about sanctions.",
        operation: "search-documents",
        sample: sampleOf(searchDocumentsFixture, ["count", "results"]),
        reply:
          "Federal Register returned official rules and notices matching `sanctions` with document numbers, agencies, publication dates, and abstracts.",
      },
    ],
  },
  operations: [searchDocuments],
};
