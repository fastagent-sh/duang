import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, textOf } from "../serve";
import searchLabelsFixture from "./fixtures/search-drug-labels.json" with {
  type: "json",
};
import { logo } from "./logo";

// OpenFDA (US Food and Drug Administration) serves official drug labeling and safety datasets at
// `api.fda.gov` anonymously (up to 40 requests/minute without a key), so operations are `anonymous`.

const ORIGIN = "https://api.fda.gov";

const searchDrugLabels: OperationDefinition = {
  name: "search-drug-labels",
  meta: {
    summary: "Search FDA drug product labels",
    description:
      "Searches `api.fda.gov/drug/label.json` using OpenFDA query syntax (such as `openfda.brand_name:advil`) for approved drug labels, manufacturers, routes, indications, and warnings.",
  },
  examples: [
    { input: { query: { search: "openfda.brand_name:advil", limit: 3 } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      search: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
      skip: { type: "integer", minimum: 0 },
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
        response.status === 404 ||
        (response.status === 200 &&
          Array.isArray(results) &&
          results.length === 0)
      );
    },
  },
  request: {
    method: "GET",
    path: "/drug/label.json",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "drugs.search",
    input: (asked) => {
      const safe = String(asked.query).replace(/["\\]/g, "").trim();
      return {
        query: {
          search: `openfda.brand_name:"${safe}"+openfda.generic_name:"${safe}"`,
          limit: typeof asked.limit === "number" ? asked.limit : 5,
        },
      };
    },
    output: ({ response }) => ({
      drugs: entries(
        at(response.body, "results"),
        (item) => {
          const openfda = at(item, "openfda");
          const indications = textOf(at(item, "indications_and_usage", 0));
          const warnings = textOf(at(item, "warnings", 0));
          return {
            brand_name:
              textOf(at(openfda, "brand_name", 0)) ??
              textOf(at(openfda, "generic_name", 0)),
            generic_name: textOf(at(openfda, "generic_name", 0)),
            manufacturer: textOf(at(openfda, "manufacturer_name", 0)),
            route: textOf(at(openfda, "route", 0)),
            product_type: textOf(at(openfda, "product_type", 0)),
            ...(indications === undefined
              ? {}
              : { indications: indications.slice(0, 600) }),
            ...(warnings === undefined
              ? {}
              : { warnings: warnings.slice(0, 600) }),
            effective_date: textOf(at(item, "effective_time")),
          };
        },
        ["brand_name"],
      ),
    }),
  },
};

export const openfda: ProviderDefinition = {
  name: "openfda",
  hosts: [ORIGIN],
  meta: {
    title: "OpenFDA",
    topics: ["papers"],
    kind: "data",
    logo,
    summary:
      "Official US FDA public drug label API: brand and generic names, manufacturers, indications, routes, and safety warnings.",
    homepage: "https://open.fda.gov/",
    documentation: "https://open.fda.gov/apis/drug/label/",
    ask: [
      {
        say: "Look up FDA drug labels for Advil.",
        operation: "search-drug-labels",
        sample: sampleOf(searchLabelsFixture, ["results"]),
        reply:
          "OpenFDA drug label records for **Advil** (ibuprofen) with manufacturer, route, indications, and warnings.",
      },
    ],
  },
  operations: [searchDrugLabels],
};
