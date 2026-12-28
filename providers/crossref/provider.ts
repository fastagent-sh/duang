import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, listOf, textOf, wholeOf } from "../serve";
import searchWorksFixture from "./fixtures/search-works.json" with {
  type: "json",
};
import { logo } from "./logo";

// Crossref is the official DOI registration agency indexing 150M+ scholarly articles, conference
// papers, preprints, and books via an anonymous public JSON REST API (`api.crossref.org/works`).

const ORIGIN = "https://api.crossref.org";

function stripXml(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const cleaned = text
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

const searchWorks: OperationDefinition = {
  name: "search-works",
  meta: {
    summary: "Search Crossref DOI scholarly works across all disciplines",
    description:
      "Searches Crossref's metadata index of 150M+ DOIs (`query`, `rows`, `offset`, `sort`) and returns titles, DOI URLs, authors, publication years, citation counts, and abstracts when published.",
  },
  examples: [{ input: { query: { query: "transformer", rows: 3 } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      query: { type: "string", minLength: 1 },
      rows: { type: "integer", minimum: 1, maximum: 100 },
      offset: { type: "integer", minimum: 0 },
      sort: { type: "string" },
      order: { type: "string", enum: ["asc", "desc"] },
    },
    required: ["query"],
  }),
  output: {
    type: "object",
    properties: {
      status: { type: "string" },
      message: { type: "object" },
    },
    required: ["message"],
  },
  noResult: {
    when: ({ response }) => {
      const items = at(response.body, "message", "items");
      return (
        response.status === 200 && Array.isArray(items) && items.length === 0
      );
    },
  },
  request: {
    method: "GET",
    path: "/works",
    headers: {
      accept: "application/json",
      "user-agent": "duang/1.0 (mailto:dev@duang.ai)",
    },
  },
  capability: {
    name: "papers.search",
    input: (asked) => ({
      query: {
        query: String(asked.query),
        rows: typeof asked.limit === "number" ? asked.limit : 10,
      },
    }),
    output: ({ response }) => ({
      results: entries(
        at(response.body, "message", "items"),
        (item) => {
          const titles = listOf(at(item, "title"))
            .map((t) => textOf(t))
            .filter((t): t is string => t !== undefined);
          const title = stripXml(titles[0]);
          const doi = textOf(at(item, "DOI"));
          const url =
            doi !== undefined
              ? `https://doi.org/${doi}`
              : textOf(at(item, "URL"));
          const authors = listOf(at(item, "author"))
            .map((a) => {
              const given = textOf(at(a, "given"));
              const family = textOf(at(a, "family"));
              if (given && family) return `${given} ${family}`;
              return family ?? given ?? textOf(at(a, "name"));
            })
            .filter((name): name is string => name !== undefined);
          const dateParts = listOf(at(item, "issued", "date-parts"));
          const firstParts = listOf(dateParts[0]);
          const year = wholeOf(firstParts[0]);
          const citations = wholeOf(at(item, "is-referenced-by-count"));
          const snippet = stripXml(textOf(at(item, "abstract")));
          return {
            title,
            url,
            ...(authors.length === 0 ? {} : { authors }),
            ...(year === undefined ? {} : { year }),
            ...(citations === undefined ? {} : { citations }),
            ...(snippet === undefined ? {} : { snippet }),
          };
        },
        ["title", "url"],
      ),
    }),
  },
};

export const crossref: ProviderDefinition = {
  name: "crossref",
  meta: {
    title: "Crossref",
    topics: ["papers"],
    kind: "data",
    logo,
    summary:
      "Official DOI registry indexing 150M+ scholarly papers, proceedings, and citation counts across all disciplines.",
    homepage: "https://www.crossref.org",
    ask: [
      {
        say: "Search Crossref DOI records for papers about transformers.",
        operation: "search-works",
        sample: sampleOf(searchWorksFixture),
        reply:
          "Crossref returned matching DOI records including **Transformer ratings and transformer life** (1998, `10.1049/ic:19981011`).",
      },
    ],
  },
  hosts: [ORIGIN],
  headers: { Accept: "application/json" },
  operations: [searchWorks],
};
