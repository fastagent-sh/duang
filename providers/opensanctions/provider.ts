import {
  at,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, listOf, textOf, wholeOf } from "../serve";
import searchEntitiesFixture from "./fixtures/search-entities.json" with {
  type: "json",
};
import { logo } from "./logo";

// OpenSanctions aggregates global sanctions lists, politically exposed persons (PEPs), and
// compliance watchlists behind `api.opensanctions.org/search/default`, authenticated via
// `Authorization: ApiKey {key}`.

const ORIGIN = "https://api.opensanctions.org";

function stringList(value: Json | undefined): string[] {
  return listOf(value)
    .map((v) => textOf(v))
    .filter((v): v is string => v !== undefined);
}

const searchEntities: OperationDefinition = {
  name: "search-entities",
  meta: {
    summary: "Search global sanctions, PEPs, and watchlists on OpenSanctions",
    description:
      "Queries the consolidated OpenSanctions default dataset (`q`, `schema`, `countries`, `limit`, `offset`) and returns matched entities with canonical ID, name, schema type, target status, risk topics, countries, and source datasets.",
  },
  examples: [{ input: { query: { q: "Wagner Group", limit: 3 } } }],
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
      schema: {
        type: "string",
        enum: ["Thing", "Person", "Company", "Organization", "LegalEntity"],
      },
      countries: { type: "string", minLength: 2, maxLength: 2 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
      offset: { type: "integer", minimum: 0 },
    },
    required: ["q"],
  }),
  output: {
    type: "object",
    properties: {
      total: { type: "object" },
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
    path: "/search/default",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "compliance.sanctions.search",
    input: (asked) => ({
      query: {
        q: String(asked.query),
        schema:
          typeof asked.entity_type === "string" ? asked.entity_type : undefined,
        countries:
          typeof asked.country === "string"
            ? asked.country.toLowerCase()
            : undefined,
        limit: typeof asked.limit === "number" ? asked.limit : 10,
      },
    }),
    output: ({ response }) => {
      const total = wholeOf(at(response.body, "total", "value"));
      return {
        ...(total === undefined ? {} : { total }),
        entities: entries(
          at(response.body, "results"),
          (item) => {
            const id = textOf(at(item, "id"));
            const target = at(item, "target");
            const countries = stringList(at(item, "properties", "country"));
            const topics = stringList(at(item, "properties", "topics"));
            const datasets = stringList(at(item, "datasets"));
            return {
              id,
              name: textOf(at(item, "caption")),
              entity_type: textOf(at(item, "schema")),
              target: typeof target === "boolean" ? target : undefined,
              ...(countries.length === 0 ? {} : { countries }),
              ...(topics.length === 0 ? {} : { topics }),
              ...(datasets.length === 0 ? {} : { datasets }),
              url:
                id !== undefined
                  ? `https://www.opensanctions.org/entities/${encodeURIComponent(id)}/`
                  : undefined,
              first_seen: textOf(at(item, "first_seen")),
              last_seen: textOf(at(item, "last_seen")),
            };
          },
          ["id", "name", "url"],
        ),
      };
    },
  },
};

export const opensanctions: ProviderDefinition = {
  name: "opensanctions",
  meta: {
    title: "OpenSanctions",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Global sanctions lists, politically exposed persons (PEPs), and compliance watchlists.",
    homepage: "https://www.opensanctions.org",
    documentation: "https://www.opensanctions.org/docs/api/",
    ask: [
      {
        say: "Screen Wagner Group against global sanctions watchlists.",
        operation: "search-entities",
        sample: sampleOf(searchEntitiesFixture, ["total", "results"]),
        reply:
          "OpenSanctions matched **PMC Wagner** (`Q36597284`, target: true) across multiple sanctions datasets (`ca_dfatd_sema_sanctions`, `ch_seco_sanctions`, and more).",
      },
    ],
    keySource: {
      url: "https://www.opensanctions.org/api/",
      steps: [
        "Request an OpenSanctions API key on the API portal.",
        "Copy the API key.",
      ],
    },
  },
  hosts: [ORIGIN],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "ApiKey {key}" }],
  },
  failure: ({ response }) =>
    response.status === 429
      ? "rate_limited"
      : response.status === 402
        ? "provider_rejected"
        : undefined,
  operations: [searchEntities],
};
