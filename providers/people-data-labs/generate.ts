// Writes the operations of providers/people-data-labs from the OpenAPI document that People Data
// Labs keeps on GitHub (peopledatalabs/openAPI-specifications, pdl-specs.json).
//
//   bun providers/people-data-labs/generate.ts && bunx biome check --write providers/people-data-labs
//
// The document gives a path and its parameters but no words about what a request is for, so what
// each says here is written from People Data Labs' documentation of it. An operation is named by
// its path (`person-enrich`), and a POST that is the same request as a GET with its input in a
// JSON body is named for it with `-post`. The POSTs only read, so they are reads.
import { fetchJson, generate } from "../generate-openapi";

const URL =
  "https://raw.githubusercontent.com/peopledatalabs/openAPI-specifications/main/pdl-specs.json";

/** What each request is for, by its method and path. */
const SAID: Record<string, { summary: string; description: string }> = {
  "GET /v5/person/enrich": {
    summary: "Find the one person that matches what is known of them.",
    description:
      "Enriches a person: give whatever identifies them (a `profile` URL, an `email`, a `phone`, a `pdl_id`, or a `name` with a `company`, `school` or `location`) and get the best-matching record: work history, education, emails, phones, social profiles and location. `min_likelihood` (1 to 10) says how sure a match must be, and `required` which fields the record must have. A person that is not found is a 404, which is not charged.",
  },
  "GET /v5/person/identify": {
    summary: "List the people that may match what is known, best match first.",
    description:
      "Identifies a person: like `person-enrich`, but when what is known is not enough for one person it returns every record that may match, each with a `match_score` and the fields that matched, up to the `size` asked for. Use it to choose between people, or when a name is common.",
  },
  "GET /v5/person/search": {
    summary: "Search the people dataset with an Elasticsearch query or SQL.",
    description:
      "Searches over 3 billion person records for the people that fit a description, such as marketing managers at SaaS companies in Berlin (by job title, company, industry, location, skills, school). `query` is an Elasticsearch query as JSON text, or `sql` is a SQL statement (`SELECT * FROM person WHERE ...`); give one of them. `size` is how many records to return (up to 100), and `scroll_token`, from the last answer, asks for the next page. A search that finds nothing is a 404. `person-search-post` takes the same input as a JSON body, which suits a long query.",
  },
  "POST /v5/person/search": {
    summary: "Search the people dataset, with the query as a JSON body.",
    description:
      "The same search as `person-search`, with `query` (an Elasticsearch query) or `sql`, `size`, `scroll_token`, `dataset` and `data_include` as the JSON body. Use it for a query too long for an address. It only reads.",
  },
  "GET /v5/person/retrieve/{person_id}": {
    summary: "Get a person's record by its People Data Labs id.",
    description:
      "Retrieves the record of one person by their `person_id`, the `id` that a search, an enrichment or an identification returned.",
  },
  "POST /v5/person/retrieve/bulk": {
    summary: "Get the records of many people by their People Data Labs ids.",
    description:
      "Retrieves up to 100 person records in one request: `requests` is a list of `{ id }`, each the `id` that a search, an enrichment or an identification returned. It only reads.",
  },
  "GET /v5/company/clean": {
    summary:
      "Clean a company's name, website or profile into the company it is.",
    description:
      "Cleans what is known of a company (`name`, `website` or `profile`) into its canonical name, website, profile URLs and id. Use it to match company names that are written many ways.",
  },
  "POST /v5/company/clean": {
    summary: "Clean a company, with its input as a JSON body.",
    description:
      "The same as `company-clean`, with `name`, `website` and `profile` as the JSON body. It only reads.",
  },
  "GET /v5/school/clean": {
    summary: "Clean a school's name, website or profile into the school it is.",
    description:
      "Cleans what is known of a school (`name`, `website` or `profile`) into its canonical name, website, profile URLs and id.",
  },
  "POST /v5/school/clean": {
    summary: "Clean a school, with its input as a JSON body.",
    description:
      "The same as `school-clean`, with `name`, `website` and `profile` as the JSON body. It only reads.",
  },
  "GET /v5/location/clean": {
    summary: "Clean a place written as free text into a structured location.",
    description:
      "Cleans a `location` written any way (such as `SF bay area`) into a structured one: locality, region, country, continent, coordinates and a formatted name.",
  },
  "POST /v5/location/clean": {
    summary: "Clean a location, with its input as a JSON body.",
    description:
      "The same as `location-clean`, with `location` as the JSON body. It only reads.",
  },
  "GET /v5/company/enrich": {
    summary: "Find the one company that matches what is known of it.",
    description:
      "Enriches a company: give its `website`, `name`, `profile` (a LinkedIn or other social URL), `ticker` or `pdl_id` and get its record: size, industry, founding year, headquarters, funding, social profiles and tags. `min_likelihood` says how sure a match must be. A company that is not found is a 404, which is not charged.",
  },
  "GET /v5/company/search": {
    summary: "Search the companies dataset with an Elasticsearch query or SQL.",
    description:
      "Searches over 20 million company records for the companies that fit a description, such as SaaS companies in Berlin with 50 to 200 employees (by industry, size, location, founding year, funding, tags). `query` is an Elasticsearch query as JSON text, or `sql` is a SQL statement (`SELECT * FROM company WHERE ...`); give one of them. `size` is how many records to return, and `scroll_token` asks for the next page. A search that finds nothing is a 404.",
  },
  "POST /v5/company/search": {
    summary: "Search the companies dataset, with the query as a JSON body.",
    description:
      "The same search as `company-search`, with the query as the JSON body. Use it for a query too long for an address. It only reads.",
  },
  "GET /v5/autocomplete": {
    summary:
      "Complete a partial value of a field: company, school, title, skill, location.",
    description:
      "Completes the start of a value of a `field` (such as `title`, `company`, `school`, `skill`, `location`, `major`, `role`) into the values that the dataset has, with how many records have each. Use it to find the exact spelling for a `person-search` or `company-search` query.",
  },
  "POST /v5/autocomplete": {
    summary:
      "Complete a partial value of a field, with its input as a JSON body.",
    description:
      "The same as `autocomplete`, with `field`, `text` and `size` as the JSON body. It only reads.",
  },
  "GET /v5/ip/enrich": {
    summary: "Look up where an IP address is, and who and what is behind it.",
    description:
      "Enriches an `ip`: its location and metadata (the network, the company that has it, whether it is a proxy), and with `return_person` the people known to use it.",
  },
  "GET /v5/job_title/enrich": {
    summary:
      "Turn a job title into its cleaned form, role, sub role and levels.",
    description:
      "Enriches a `job_title`: the cleaned title, its role and sub-role, its seniority levels, similar titles and the skills that go with it.",
  },
  "POST /v5/job_title/enrich": {
    summary: "Enrich a job title, with its input as a JSON body.",
    description:
      "The same as `job-title-enrich`, with `job_title` as the JSON body. It only reads.",
  },
  "GET /v5/skill/enrich": {
    summary: "Turn a skill into its cleaned name, with the skills near it.",
    description:
      "Enriches a `skill`: the cleaned name and the skills that are related to it.",
  },
};

const document = (await fetchJson(URL)) as {
  paths: Record<string, Record<string, unknown>>;
};

generate({
  provider: "people-data-labs",
  source: "peopledatalabs/openAPI-specifications pdl-specs.json",
  document,
  read: [
    "post-v5-person-search",
    "post-v5-person-retrieve-bulk",
    "post-v5-company-clean",
    "post-v5-school-clean",
    "post-v5-location-clean",
    "post-v5-company-search",
    "post-v5-autocomplete",
    "post-v5-job-title-enrich",
  ],
  examples: {
    "post-v5-person-search": {
      body: {
        query: {
          bool: { must: [{ term: { job_title_role: "engineering" } }] },
        },
        size: 3,
      },
    },
    "post-v5-company-search": {
      body: {
        query: {
          bool: { must: [{ term: { industry: "computer software" } }] },
        },
        size: 3,
      },
    },
  },
  prepare: (operation, { method, path }) => {
    // The document says a body's `query` is a string, but what it takes is an Elasticsearch query
    // as an object, as the documentation's own examples send it, or as JSON text.
    const media = (
      operation.requestBody as
        | {
            content?: Record<
              string,
              {
                schema?: {
                  properties?: Record<string, Record<string, unknown>>;
                };
              }
            >;
          }
        | undefined
    )?.content?.["application/json"]?.schema?.properties?.query;
    if (media !== undefined) media.type = ["object", "string"];
    const said = SAID[`${method} ${path}`];
    if (said === undefined) return;
    operation.summary = said.summary;
    operation.description = said.description;
  },
  place: (found) => {
    const tag = found.tags[0] ?? "";
    return (
      tag.replace(/ Endpoints$/, "").replace(/ Enrichment$/, "") || "Other"
    );
  },
  rename: (found) => {
    const base = found.path
      .replace(/^\/v5\//, "")
      .replace(/\/\{[^}]*\}/, "")
      .replace(/[/_]+/g, "-");
    const sibling = document.paths[found.path.replace(/^\/v5/, "/v5")]?.get;
    return found.method === "POST" && sibling !== undefined
      ? `${base}-post`
      : base;
  },
});
