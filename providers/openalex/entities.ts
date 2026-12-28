import { at, type OperationDefinition } from "@duang-ai/engine/definition";
import { parameters } from "../input";
import {
  entity,
  filterNote,
  groupNote,
  listOperation,
  meta,
  select,
  selectNote,
} from "./shared";

// The rest of what OpenAlex lists: the entities that works are about and published in, its
// vocabularies, and the calls that are not a list of one entity (a typeahead, the tagging of a
// text). The lists are read as `search-works` and the others are, and are in the same
// shape, `{ meta, results }`.

interface Kind {
  /** The path of the list, which is also what the single is asked for under. */
  readonly path: string;
  readonly noun: string;
  /** What each result has, and what it is for. */
  readonly description: string;
  readonly example: { readonly search?: string; readonly filter?: string };
}

const kinds: readonly Kind[] = [
  {
    path: "sources",
    noun: "Sources (journals, conferences, repositories)",
    description:
      "each with its `id`, `issn_l`, `display_name`, `type`, `host_organization_name`, `works_count`, `cited_by_count`, `summary_stats`, `is_oa`, `is_in_doaj` and `apc_prices`. `filter` narrows by a field, such as `type:journal,is_oa:true`, and `sort` orders by one (`cited_by_count:desc`).",
    example: { search: "nature" },
  },
  {
    path: "publishers",
    noun: "Publishers",
    description:
      "each with its `id`, `display_name`, `alternate_titles`, `country_codes`, `hierarchy_level`, `parent_publisher`, `works_count` and `cited_by_count`. A publisher is the organization behind sources.",
    example: { search: "elsevier" },
  },
  {
    path: "funders",
    noun: "Research funders",
    description:
      "each with its `id`, `display_name`, `country_code`, `description`, `homepage_url`, `awards_count`, `works_count` and `cited_by_count`. `filter` narrows by a field, such as `country_code:US`.",
    example: { search: "national science foundation" },
  },
  {
    path: "awards",
    noun: "Awards (grants)",
    description:
      "each with its `id`, `display_name`, `description`, `funder_award_id`, `funder`, `amount`, `currency` and `funded_outputs_count`. `filter` narrows by a field, such as `funder.id:F4320306076`.",
    example: { search: "quantum" },
  },
  {
    path: "topics",
    noun: "Topics (about 4,500 fine-grained subjects)",
    description:
      "each with its `id`, `display_name`, `description`, `keywords`, `subfield`, `field`, `domain`, `works_count` and `cited_by_count`.",
    example: { search: "diabetes" },
  },
  {
    path: "subfields",
    noun: "Subfields (252 mid-level subjects)",
    description:
      "each with its `id`, `display_name`, `description`, `field`, `domain`, `topics`, `works_count` and `cited_by_count`.",
    example: { search: "oncology" },
  },
  {
    path: "fields",
    noun: "Fields (26 broad disciplines)",
    description:
      "each with its `id`, `display_name`, `description`, `domain`, `subfields`, `works_count` and `cited_by_count`.",
    example: {},
  },
  {
    path: "domains",
    noun: "Domains (the 4 top-level branches of science)",
    description:
      "each with its `id`, `display_name`, `description`, `fields`, `works_count` and `cited_by_count`.",
    example: {},
  },
  {
    path: "keywords",
    noun: "Keywords (short phrases that works are tagged with)",
    description:
      "each with its `id`, `display_name`, `description`, `primary_topic`, `topics`, `works_count` and `cited_by_count`.",
    example: { search: "graph neural network" },
  },
  {
    path: "sdgs",
    noun: "UN Sustainable Development Goals",
    description:
      "each with its `id`, `display_name`, `description`, `works_count` and `cited_by_count`. There are 17.",
    example: {},
  },
  {
    path: "study-designs",
    noun: "Study designs (such as randomized controlled trial)",
    description:
      "each with its `id`, `display_name`, `description`, `pubmed_publication_types`, `works_count` and `cited_by_count`. There are 7.",
    example: {},
  },
  {
    path: "work-types",
    noun: "Work types (article, book, dataset and the rest)",
    description:
      "each with its `id`, `display_name`, `description`, `is_traditional`, `works_count` and `cited_by_count`.",
    example: {},
  },
  {
    path: "source-types",
    noun: "Source types (journal, repository, conference and the rest)",
    description:
      "each with its `id`, `display_name`, `description`, `works_count` and `cited_by_count`.",
    example: {},
  },
  {
    path: "institution-types",
    noun: "Institution types (education, company, government and the rest)",
    description:
      "each with its `id`, `display_name`, `description`, `works_count` and `cited_by_count`.",
    example: {},
  },
  {
    path: "countries",
    noun: "Countries",
    description:
      "each with its `id`, `display_name`, `country_code`, `alpha_3`, `continent`, `is_global_south`, `works_count` and `cited_by_count`.",
    example: { search: "switzerland" },
  },
  {
    path: "continents",
    noun: "Continents",
    description:
      "each with its `id`, `display_name`, `description` and `countries`. There are 7.",
    example: {},
  },
  {
    path: "languages",
    noun: "Languages that works are written in",
    description:
      "each with its `id` (the ISO 639-1 code), `display_name`, `works_count` and `cited_by_count`.",
    example: {},
  },
  {
    path: "licenses",
    noun: "Licenses that works are published under",
    description:
      "each with its `id`, `display_name`, `url`, `description`, `works_count` and `cited_by_count`.",
    example: {},
  },
  {
    path: "indexes",
    noun: "The databases that works are indexed in (Scopus, Web of Science and the rest)",
    description:
      "each with its `id`, `display_name`, `description`, `works_count` and `cited_by_count`.",
    example: {},
  },
  {
    path: "source-lists",
    noun: "Lists of sources (DOAJ and the rest)",
    description:
      "each with its `id`, `display_name`, `description`, `maintainer`, `url`, `list_version`, `sources_count` and `works_count`.",
    example: {},
  },
  {
    path: "locations",
    noun: "Locations (every copy of a work that was harvested, one row for each)",
    description:
      "each with its `id`, `work_id`, `native_id`, `doi`, `title`, `type`, `source_name`, `publisher`, `source_id` and `is_oa`. There are hundreds of millions, so a filter is needed, such as `work_id:W2741809807`.",
    example: { filter: "work_id:W2741809807" },
  },
  {
    path: "raw-affiliation-strings",
    noun: "Raw affiliation strings (as authors print them)",
    description:
      "each with its `raw_affiliation_string`, `works_count`, `institution_ids_final` (the institutions that OpenAlex matched it to) and `countries`. `search` looks in the strings.",
    example: { search: "massachusetts institute of technology" },
  },
];

const searches: OperationDefinition[] = kinds.map((kind) =>
  listOperation(
    `search-${kind.path}`,
    `/${kind.path}`,
    kind.noun,
    `Returns ${kind.path.replace(/-/g, " ")}, best match first when \`search\` is given, as \`{ meta, results }\`: \`meta.count\` is how many there are in all, and \`results\` is one page of them, ${kind.description} \`per_page\` is from 1 to 100 (25 by default) and \`page\` starts from 1. To read one in full, use \`entity\`.`,
    [
      { input: { query: { ...kind.example, per_page: 3 } } },
      {
        input: {
          query: { ...kind.example, per_page: 3, select: "id,display_name" },
        },
      },
    ],
    [filterNote, selectNote, groupNote],
  ),
);

// The things that a single is asked for under, which are every list that has an id of its own and
// that has no operation of its own for it (`work` and `author` take more kinds of id).
const SINGLES = [
  "sources",
  "institutions",
  "publishers",
  "funders",
  "awards",
  "topics",
  "subfields",
  "fields",
  "domains",
  "keywords",
  "sdgs",
  "study-designs",
  "work-types",
  "source-types",
  "institution-types",
  "countries",
  "continents",
  "languages",
  "licenses",
  "indexes",
  "source-lists",
] as const;

const singleOperation: OperationDefinition = {
  name: "entity",
  meta: meta(
    "One source, institution, publisher, funder, award, topic or vocabulary entry in full, by its id.",
    "Returns the one entity of the kind `entity` with this `id`: a source (`S2764455111`), institution (`I63966007`, or `ror:042nb2s44`), publisher (`P4310319965`), funder (`F4320306076`), award (`G1234567890`), topic (`T10560`), subfield (`2712`), field (`27`), domain (`4`), keyword (`type-1-diabetes`), SDG (`3`), country (`US`), continent (`Q46`), language (`en`), license (`cc-by`), work type (`article`), source type (`journal`) and the rest. The fields are as the matching `search-` operation lists, and more. An id that nothing has is answered with a web page, which duang does not return, so the call is rejected. For a work or an author, use `work` and `author`.",
    [selectNote],
  ),
  examples: [
    { input: { path: { entity: "institutions", id: "I63966007" } } },
    {
      input: {
        path: { entity: "countries", id: "US" },
        query: { select: "id,display_name" },
      },
    },
  ],
  effect: "read",
  input: parameters({
    path: {
      entity: { enum: [...SINGLES] },
      id: { type: "string", pattern: "^[A-Za-z0-9:._-]{1,100}$" },
    },
    query: { select: select },
  }),
  output: entity,
  request: {
    method: "GET",
    path: "/{entity}/{id}",
  },
};

const AUTOCOMPLETE = [
  "works",
  "authors",
  "sources",
  "institutions",
  "topics",
  "keywords",
  "publishers",
  "funders",
] as const;

const autocomplete: OperationDefinition = {
  name: "autocomplete",
  meta: meta(
    "Names that start like what is typed, for finding the id of an entity.",
    "Returns up to 10 suggestions in `results` for the text `q`, best first, each with its `id`, `display_name`, `hint` (what tells similar ones apart: an author's institution, a source's publisher, a work's authors), `cited_by_count`, `works_count`, `entity_type` and `external_id` (a DOI, ORCID or ROR). It is the quick way from a name to an id, where `search-` operations return whole records. `entity` is the kind to suggest. A text that matches nothing is not an error: the call ends with no result.",
  ),
  examples: [
    { input: { path: { entity: "institutions" }, query: { q: "flori" } } },
    { input: { path: { entity: "authors" }, query: { q: "yoshua beng" } } },
  ],
  effect: "read",
  input: parameters({
    path: { entity: { enum: [...AUTOCOMPLETE] } },
    query: { q: { type: "string", minLength: 1, maxLength: 200 } },
    required: ["q"],
  }),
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
  output: {
    type: "object",
    properties: { results: { type: "array" } },
    required: ["results"],
  },
  request: {
    method: "GET",
    path: "/autocomplete/{entity}",
  },
};

const tagText: OperationDefinition = {
  name: "tag-text",
  meta: meta(
    "The topics and keywords that a text is about, as OpenAlex would tag a paper.",
    "Returns, for a `title` and an optional `abstract`, the `primary_topic` (with its subfield, field and domain), the best `topics` and the `keywords`, each with a `score` from 0 to 1. It is the classifier that tags every work in OpenAlex, applied to the text given, such as an unpublished paper or a grant proposal. A title that says nothing of its subject gives no topics, with `meta.note` saying so; an abstract helps a great deal.",
  ),
  examples: [
    { input: { query: { title: "type 1 diabetes research for children" } } },
    {
      input: {
        query: {
          title: "Insulin pumps in young patients",
          abstract: "We compare closed-loop insulin delivery with injections.",
        },
      },
    },
  ],
  effect: "read",
  input: parameters({
    query: {
      title: { type: "string", minLength: 1, maxLength: 500 },
      abstract: { type: "string", minLength: 1, maxLength: 5000 },
    },
    required: ["title"],
  }),
  output: {
    type: "object",
    properties: {
      topics: { type: "array" },
      keywords: { type: "array" },
    },
  },
  request: {
    method: "GET",
    path: "/text",
  },
};

export const entities: readonly OperationDefinition[] = [
  ...searches,
  singleOperation,
  autocomplete,
  tagText,
];
