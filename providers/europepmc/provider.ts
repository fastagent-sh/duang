import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, listOf, textOf, wholeOf } from "../serve";
import searchPapersFixture from "./fixtures/search-papers.json" with {
  type: "json",
};
import { logo } from "./logo";

// Europe PMC (EMBL-EBI) indexes PubMed, PubMed Central, and life-science preprints with a single
// anonymous JSON REST endpoint (`www.ebi.ac.uk/europepmc/webservices/rest/search`), requiring no
// API key (`anonymous`). Serves `papers.search` alongside OpenAlex, Semantic Scholar, and arXiv.

const ORIGIN = "https://www.ebi.ac.uk";

function stripXml(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const cleaned = text
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

const searchPapers: OperationDefinition = {
  name: "search-papers",
  meta: {
    summary: "Search PubMed and Europe PMC biomedical literature",
    description:
      "Searches PubMed, PubMed Central, and life-science preprints via Europe PMC (`query`, `pageSize`, `resultType=core`). Returns titles, PMIDs, DOIs, authors, publication years, citation counts, and abstracts.",
  },
  examples: [
    {
      input: {
        query: {
          query: "crispr",
          format: "json",
          pageSize: 3,
          resultType: "core",
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      query: { type: "string", minLength: 1 },
      format: { type: "string", enum: ["json"] },
      pageSize: { type: "integer", minimum: 1, maximum: 100 },
      resultType: { type: "string", enum: ["lite", "core"] },
      cursorMark: { type: "string" },
      sort: { type: "string" },
    },
    required: ["query"],
  }),
  output: {
    type: "object",
    properties: {
      hitCount: { type: "integer" },
      resultList: { type: "object" },
    },
    required: ["resultList"],
  },
  noResult: {
    when: ({ response }) => {
      const list = at(response.body, "resultList", "result");
      return (
        response.status === 200 && Array.isArray(list) && list.length === 0
      );
    },
  },
  request: {
    method: "GET",
    path: "/europepmc/webservices/rest/search",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "papers.search",
    input: (asked) => ({
      query: {
        query: String(asked.query),
        format: "json",
        pageSize: typeof asked.limit === "number" ? asked.limit : 10,
        resultType: "core",
      },
    }),
    output: ({ response }) => ({
      results: entries(
        at(response.body, "resultList", "result"),
        (item) => {
          const doi = textOf(at(item, "doi"));
          const pmid = textOf(at(item, "pmid"));
          const id = textOf(at(item, "id"));
          const source = textOf(at(item, "source")) ?? "MED";
          const url =
            doi !== undefined
              ? `https://doi.org/${doi}`
              : pmid !== undefined
                ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`
                : id !== undefined
                  ? `https://europepmc.org/article/${source}/${id}`
                  : undefined;
          const authors = listOf(at(item, "authorList", "author"))
            .map((a) => textOf(at(a, "fullName")))
            .filter((name): name is string => name !== undefined);
          const yearRaw = textOf(at(item, "pubYear"));
          const year =
            yearRaw !== undefined && /^\d{4}$/.test(yearRaw)
              ? Number(yearRaw)
              : undefined;
          const snippet = stripXml(textOf(at(item, "abstractText")));
          return {
            title: stripXml(textOf(at(item, "title"))),
            ...(url === undefined ? {} : { url }),
            ...(authors.length === 0 ? {} : { authors }),
            ...(year === undefined ? {} : { year }),
            citations: wholeOf(at(item, "citedByCount")),
            ...(snippet === undefined ? {} : { snippet }),
          };
        },
        ["title", "url"],
      ),
    }),
  },
};

export const europepmc: ProviderDefinition = {
  name: "europepmc",
  hosts: [ORIGIN],
  meta: {
    title: "Europe PMC (PubMed)",
    topics: ["papers"],
    kind: "data",
    logo,
    summary:
      "EMBL-EBI Europe PMC & PubMed biomedical literature API: titles, PMIDs, DOIs, authors, abstracts, and citation counts.",
    homepage: "https://europepmc.org/",
    documentation: "https://europepmc.org/RestfulWebService",
    ask: [
      {
        say: "Search PubMed via Europe PMC for CRISPR papers.",
        operation: "search-papers",
        sample: sampleOf(searchPapersFixture, ["hitCount", "resultList"]),
        reply:
          "Europe PMC returns matching PubMed and PMC articles with PMIDs, DOIs, authors, publication years, citation counts, and abstracts.",
      },
    ],
  },
  operations: [searchPapers],
};
