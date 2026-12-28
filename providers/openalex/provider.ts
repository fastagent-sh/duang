import {
  at,
  type CostDefinition,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, namesOf, textOf, wholeOf } from "../serve";
import { entities } from "./entities";
import searchWorksFixture from "./fixtures/search-works.json" with {
  type: "json",
};
import { logo } from "./logo";

// OpenAlex is the open catalogue of scholarly works, their authors, institutions and the citations
// between them, for free. It is served with a team's own key, which OpenAlex issues for nothing:
// without one, a request shares a daily budget of $0.10 with every other request from the same
// address, and every call from a deployment comes from one address, so that budget would be spent
// by the other teams. With a key the budget is the team's own ($1 a day).
//
// Checked against recorded responses (fixtures/, recorded with record.ts). A list is `{meta,
// results}`, and a search that finds nothing is a 200 with an empty `results`. A filter or a sort
// that OpenAlex does not know is a 400 JSON body that names what is valid. An unknown key is a 401.
// One entity that does not exist is a 404 with a web page and not JSON, which duang refuses as
// content it does not read, so that call is rejected and is not a miss (it is not recorded either).
// Not recorded, taken from OpenAlex's documentation: the 403 for a new key whose owner has not yet
// clicked the link that OpenAlex emails.
//
// What a call costs is in its answer: `meta.cost_usd`, in dollars at OpenAlex's list prices ($0.0001
// for a list or a filter, $0.001 for a search, 0 for the typeahead), recorded with every list and
// group, and the same in the header `X-RateLimit-Credits-Used`. A list, a search and a typeahead are
// metered in millionths of a dollar by it, and the most one may come to is $0.002, a search that
// is reranked (`rerank=true`, $0.001 more). Reading one entity by its id is free and has no `meta`,
// so it is metered with nothing. The tagging of a text (`tag-text`), deprecated at $0.01 and with
// no cost in its answer, is not metered. The `cost_usd` is taken out of the `meta` that the caller
// gets, and `count`, beside it, stays.
//
// A work is big (its authors, its topics, its places, its references), so every operation takes
// `select`, the fields to keep, which is the way to read many without the bulk. Abstracts are
// served as an inverted index (word to positions), as OpenAlex has them, and are not turned back
// into text.
//
// A list is read by `page`, to its first 10,000 results; past that OpenAlex reads by cursor, which
// is not here, and `group_by` or a narrower filter reaches further. Not here: the collections,
// saved searches and alerts, and the curation of profiles, which are a person's own account, the
// concepts (deprecated for the topics), and the files of full texts. The lists of the other
// entities, their singles, the typeahead and the tagging of a text are in entities.ts.
import {
  entity,
  filterNote,
  groupNote,
  listOperation,
  meta,
  OPENALEX,
  select,
  selectNote,
} from "./shared";

const HELD = 2_000;

/** Where OpenAlex says what a call cost the account it was made with. */
const COST: CostDefinition = {
  amount: ({ response }) => {
    const dollars = at(response.body, "meta", "cost_usd");
    return typeof dollars === "number" ? dollars : null;
  },
  unit: "usd",
  fields: ["meta.cost_usd"],
};

const METERED: UsageDefinition = {
  meters: {
    micro_usd: {
      estimate: () => HELD,
      count: ({ response }) => {
        const dollars = at(response.body, "meta", "cost_usd");
        return typeof dollars === "number"
          ? Math.round(dollars * 1_000_000)
          : null;
      },
    },
  },
};

const FREE: UsageDefinition = { meters: {} };

/** A list, a search, a group and the typeahead say what they cost; one entity by its id is free. */
const usageOf = (
  operation: OperationDefinition,
): UsageDefinition | undefined => {
  if (operation.name === "tag-text") return undefined;
  return operation.name.startsWith("search-") ||
    operation.name === "autocomplete"
    ? METERED
    : FREE;
};

const searchWorks = listOperation(
  "search-works",
  "/works",
  "Scholarly works (papers, books, datasets)",
  `Returns works, best match first, as \`{ meta, results }\`: \`meta.count\` is how many works match in all, and \`results\` is one page of them, each with its \`id\`, \`doi\`, \`title\`, \`publication_year\`, \`type\`, \`authorships\` (authors and their institutions), \`primary_location\` (where it is published), \`open_access\`, \`cited_by_count\`, \`primary_topic\` and \`referenced_works\`. \`search\` looks in the title, the abstract and the full text. \`filter\` narrows by a field and \`sort\` orders by one (\`cited_by_count:desc\`, \`publication_date:desc\`). \`per_page\` is from 1 to 100 (25 by default) and \`page\` starts from 1. Give one of \`search\`, \`search.exact\` (the words as they are) and \`search.semantic\` (meaning). \`sample\` with \`seed\` is a random sample of that many works. To find a work by its DOI, filter \`doi:10.7717/peerj.4375\`. To read one work in full, use \`work\`.`,
  [
    { input: { query: { search: "attention is all you need", per_page: 3 } } },
    {
      input: {
        query: {
          filter: "publication_year:2023,type:article",
          sort: "cited_by_count:desc",
          per_page: 5,
          select: "id,display_name,cited_by_count",
        },
      },
    },
  ],
  [
    filterNote,
    selectNote,
    groupNote,
    "A work's `abstract_inverted_index` is the abstract as a map from each word to its positions in the text, which is how OpenAlex has it.",
    "`search.semantic` takes up to 2,000 characters, such as an abstract, and finds works close in meaning; 50 a page at most, one request a second, and only 17 filters (authors, institutions, year, type, open access and a few more).",
  ],
  {
    "search.exact": { type: "string", minLength: 1, maxLength: 500 },
    "search.semantic": { type: "string", minLength: 1, maxLength: 2000 },
    sample: { type: "integer", minimum: 1, maximum: 10000 },
    seed: { type: "integer", minimum: 0 },
  },
);

// What a search of works is to a capability: a paper is a work, found by its title, abstract or
// text. A work's DOI is the address that is given, and its own id where it has none.
function withPapers(operation: OperationDefinition): OperationDefinition {
  return {
    ...operation,
    capability: {
      name: "papers.search",
      input: (asked) => ({
        query: {
          search: asked.query,
          per_page: asked.limit,
          select:
            "id,doi,display_name,publication_year,cited_by_count,authorships",
        },
      }),
      output: ({ response }) => ({
        results: entries(
          at(response.body, "results"),
          (item) => ({
            title: textOf(at(item, "display_name")),
            url: textOf(at(item, "doi")) ?? textOf(at(item, "id")),
            authors: namesOf(at(item, "authorships"), "author", "display_name"),
            year: wholeOf(at(item, "publication_year")),
            citations: wholeOf(at(item, "cited_by_count")),
          }),
          ["title", "url"],
        ),
      }),
    },
  };
}

const searchAuthors = listOperation(
  "search-authors",
  "/authors",
  "Authors",
  "Returns authors, best match first, as `{ meta, results }`: each with its `id`, `orcid`, `display_name`, `works_count`, `cited_by_count`, `summary_stats` (`h_index`, `i10_index`), `last_known_institutions` and `topics`. `search` is a name. `filter` narrows by a field, such as `last_known_institutions.id:I63966007` for those at one institution, and `sort` orders by one (`cited_by_count:desc`). An author is OpenAlex's own disambiguation of a name, so two people of the same name can be merged and one person can be split; the ORCID is the safer handle when there is one. To read one author in full, use `author`.",
  [
    { input: { query: { search: "Jane Doe", per_page: 3 } } },
    {
      input: {
        query: {
          filter: "last_known_institutions.id:I63966007",
          sort: "cited_by_count:desc",
          per_page: 5,
          select: "id,display_name,cited_by_count",
        },
      },
    },
  ],
  [filterNote, selectNote, groupNote],
);

const searchInstitutions = listOperation(
  "search-institutions",
  "/institutions",
  "Institutions (universities, labs, companies)",
  "Returns institutions, best match first, as `{ meta, results }`: each with its `id`, `ror`, `display_name`, `country_code`, `type`, `homepage_url`, `works_count`, `cited_by_count` and `geo`. `search` is a name. `filter` narrows by a field, such as `country_code:CH` or `type:education`, and `sort` orders by one (`works_count:desc`).",
  [
    {
      input: {
        query: { search: "Massachusetts Institute of Technology", per_page: 3 },
      },
    },
    {
      input: {
        query: {
          filter: "country_code:CH,type:education",
          sort: "works_count:desc",
          per_page: 5,
          select: "id,display_name,works_count",
        },
      },
    },
  ],
  [filterNote, selectNote, groupNote],
);

function oneOperation(
  name: string,
  path: string,
  summary: string,
  description: string,
  idPattern: string,
  examples: NonNullable<OperationDefinition["examples"]>,
): OperationDefinition {
  return {
    name,
    meta: meta(summary, description, [selectNote]),
    examples,
    effect: "read",
    input: parameters({
      path: { id: { type: "string", pattern: idPattern, maxLength: 100 } },
      query: { select: select },
    }),
    output: entity,
    request: {
      method: "GET",
      path,
    },
  };
}

const work = oneOperation(
  "work",
  "/works/{id}",
  "One scholarly work in full, by its OpenAlex id or an external id.",
  "Returns the work: its title, authors with their institutions, where it is published, open access status, topics, the works it cites (`referenced_works`), the works like it (`related_works`) and its citations by year. `id` is OpenAlex's own (`W2741809807`) or an external id with its kind in front: `pmid:`, `pmcid:` or `mag:` and its number. A DOI has a slash, so it is found by `search-works` with the filter `doi:`. An id that no work has is answered with a web page, which duang does not return, so the call is rejected.",
  "^(?:W[0-9]+|(?:pmid|pmcid|mag):[A-Za-z0-9]+)$",
  [{ input: { path: { id: "W2741809807" } } }],
);

const author = oneOperation(
  "author",
  "/authors/{id}",
  "One author in full, by their OpenAlex id or ORCID.",
  "Returns the author: their name and its variants, ORCID, `works_count`, `cited_by_count`, `summary_stats`, `affiliations` over the years, `topics` and `counts_by_year`. `id` is OpenAlex's own (`A5086198262`) or `orcid:` and the ORCID (`orcid:0000-0000-0000-0001`). An id that no author has is answered with a web page, which duang does not return, so the call is rejected. To list an author's works, use `search-works` with the filter `author.id:`.",
  "^(?:A[0-9]+|orcid:[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X])$",
  [
    {
      input: {
        path: { id: "orcid:0000-0000-0000-0001" },
        query: { select: "id,display_name" },
      },
    },
  ],
);

export const openalex: ProviderDefinition = {
  name: "openalex",
  meta: {
    title: "OpenAlex",
    topics: ["papers"],
    kind: "data",
    logo,
    summary:
      "The open catalogue of research: works, authors, institutions and who cites whom.",
    homepage: "https://openalex.org",
    documentation: "https://docs.openalex.org",
    ask: [
      {
        say: "Which papers match “attention is all you need”?",
        operation: "search-works",
        sample: sampleOf(searchWorksFixture),
        reply:
          "Top matching works:\n\n1. **Attention Is All You Need** (2017, `W2626778328`) — 136,165 citations\n2. **Attention Is All You Need In Speech Separation** (2021, `W3163652268`) — 757 citations",
      },
      {
        say: "How many papers has Jane Doe written, and how often are they cited?",
        operation: "search-authors",
      },
      {
        say: "Who wrote paper W2741809807, and what does it cite?",
        operation: "work",
      },
    ],
    limits: [
      "A list reaches its first 10,000 results only; cursor paging is not served.",
      "Abstracts come as a word-to-positions index, not as text.",
      "Collections, saved searches, alerts and profile curation, which belong to a person's own account, are not served.",
    ],
    keySource: {
      url: "https://openalex.org/settings/api-key",
      steps: [
        "Sign in to OpenAlex (it is free) and open the API key page.",
        "Copy your API key.",
      ],
    },
  },
  hosts: [OPENALEX],
  headers: { Accept: "application/json" },
  // In a header, so that the key is in no address that is logged. OpenAlex reads it from `api_key`
  // in the query as well.
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: [
    withPapers(searchWorks),
    work,
    searchAuthors,
    author,
    searchInstitutions,
    ...entities,
  ].map((operation) => {
    const usage = usageOf(operation);
    return usage === undefined
      ? operation
      : { ...operation, usage, ...(usage === METERED ? { cost: COST } : {}) };
  }),
};
