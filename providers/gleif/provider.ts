import {
  at,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, textOf } from "../serve";
import getLeiFixture from "./fixtures/get-lei.json" with { type: "json" };
import searchLeiFixture from "./fixtures/search-lei.json" with { type: "json" };
import { logo } from "./logo";

// GLEIF (Global Legal Entity Identifier Foundation) operates the public Global LEI Index:
// authoritative legal entity registrations (official legal name, LEI code, jurisdiction,
// headquarters, legal form, registration authority, and active/lapsed status). The REST API
// is public, free, and requires no API key, so every operation is `anonymous`.

const ORIGIN = "https://api.gleif.org";

function mapLeiRecord(item: Json | undefined) {
  const attrs = at(item, "attributes");
  const entity = at(attrs, "entity");
  const reg = at(attrs, "registration");
  const hq = at(entity, "headquartersAddress");
  const legalAddr = at(entity, "legalAddress");
  return {
    lei: textOf(at(item, "id")) ?? textOf(at(attrs, "lei")),
    legal_name: textOf(at(entity, "legalName", "name")),
    status: textOf(at(entity, "status")),
    jurisdiction: textOf(at(entity, "jurisdiction")),
    country: textOf(at(hq, "country")) ?? textOf(at(legalAddr, "country")),
    city: textOf(at(hq, "city")) ?? textOf(at(legalAddr, "city")),
    registration_id: textOf(at(entity, "registeredAs")),
    legal_form: textOf(at(entity, "legalForm", "id")),
    registered_at: textOf(at(reg, "initialRegistrationDate")),
    next_renewal_at: textOf(at(reg, "nextRenewalDate")),
  };
}

const searchLeiRecords: OperationDefinition = {
  name: "search-lei-records",
  meta: {
    summary: "Search global legal entity (LEI) registrations",
    description:
      "Searches the Global LEI Index (`api.gleif.org/api/v1/lei-records`) by fulltext company name, registration number, or 20-character LEI, optionally narrowed by country code.",
  },
  examples: [
    { input: { query: { "filter[fulltext]": "Stripe", "page[size]": 3 } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      "filter[fulltext]": { type: "string", minLength: 2 },
      "filter[entity.legalAddress.country]": {
        type: "string",
        pattern: "^[A-Z]{2}$",
      },
      "page[size]": { type: "integer", minimum: 1, maximum: 50 },
    },
  }),
  output: {
    type: "object",
    properties: {
      data: { type: "array" },
    },
    required: ["data"],
  },
  noResult: {
    when: ({ response }) => {
      const data = at(response.body, "data");
      return (
        response.status === 404 ||
        (response.status === 200 && Array.isArray(data) && data.length === 0)
      );
    },
  },
  request: {
    method: "GET",
    path: "/api/v1/lei-records",
    headers: { accept: "application/vnd.api+json" },
  },
  capability: {
    name: "companies.registry.search",
    input: (asked) => ({
      query: {
        "filter[fulltext]": asked.query,
        ...(typeof asked.country === "string"
          ? { "filter[entity.legalAddress.country]": asked.country }
          : {}),
        "page[size]": typeof asked.limit === "number" ? asked.limit : 10,
      },
    }),
    output: ({ response }) => ({
      entities: entries(at(response.body, "data"), mapLeiRecord, [
        "lei",
        "legal_name",
      ]),
    }),
  },
};

const getLeiRecord: OperationDefinition = {
  name: "get-lei-record",
  meta: {
    summary: "Fetch a single legal entity by 20-character LEI",
    description:
      "Retrieves the authoritative GLEIF record for a 20-character Legal Entity Identifier (LEI), including legal name, registration authority ID, headquarters address, and renewal status.",
  },
  examples: [{ input: { path: { lei: "894500XJAOZKM5ACG947" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      lei: { type: "string", pattern: "^[A-Z0-9]{20}$" },
    },
  }),
  output: {
    type: "object",
    properties: {
      data: { type: "object" },
    },
    required: ["data"],
  },
  noResult: {
    when: ({ response }) => response.status === 404,
  },
  request: {
    method: "GET",
    path: "/api/v1/lei-records/{lei}",
    headers: { accept: "application/vnd.api+json" },
  },
};

export const gleif: ProviderDefinition = {
  name: "gleif",
  hosts: [ORIGIN],
  meta: {
    title: "GLEIF",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Authoritative Global Legal Entity Identifier (LEI) registry: official company names, jurisdictions, registration numbers, and entity status.",
    homepage: "https://www.gleif.org/",
    documentation: "https://www.gleif.org/en/lei-data/gleif-api",
    ask: [
      {
        say: "Find official legal entity registrations for Stripe.",
        operation: "search-lei-records",
        sample: sampleOf(searchLeiFixture, ["data"]),
        reply:
          "GLEIF returned official LEI registrations matching **Stripe**, including `The Stripe B.V.` (LEI `894500XJAOZKM5ACG947`).",
      },
      {
        say: "Look up LEI 894500XJAOZKM5ACG947.",
        operation: "get-lei-record",
        sample: sampleOf(getLeiFixture, ["data"]),
        reply:
          "LEI `894500XJAOZKM5ACG947` belongs to **The Stripe B.V.** with full registration and headquarters metadata.",
      },
    ],
  },
  operations: [searchLeiRecords, getLeiRecord],
};
