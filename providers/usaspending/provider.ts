import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, num, textOf } from "../serve";
import searchAwardsFixture from "./fixtures/search-awards.json" with {
  type: "json",
};
import { logo } from "./logo";

// USASpending.gov is the official open data source for US federal government spending and prime
// procurement contracts. Its REST API is public, free, and requires no API key (`anonymous`).

const ORIGIN = "https://api.usaspending.gov";

const DEFAULT_FIELDS = [
  "Award ID",
  "Recipient Name",
  "Award Amount",
  "Awarding Agency",
  "Start Date",
  "End Date",
  "Description",
];

const searchAwards: OperationDefinition = {
  name: "search-awards",
  meta: {
    summary: "Search US federal spending awards and contracts",
    description:
      "Posts filter criteria to `api.usaspending.gov/api/v2/search/spending_by_award/` to search US federal contracts, grants, or assistance awards with recipient, dollar amount, agency, dates, and description.",
  },
  examples: [
    {
      input: {
        body: {
          fields: DEFAULT_FIELDS,
          filters: {
            keywords: ["artificial intelligence"],
            award_type_codes: ["A", "B", "C", "D"],
          },
          limit: 3,
          page: 1,
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    body: {
      type: "object",
      properties: {
        fields: { type: "array", items: { type: "string" } },
        filters: { type: "object" },
        limit: { type: "integer", minimum: 1, maximum: 100 },
        page: { type: "integer", minimum: 1 },
      },
      required: ["fields", "filters"],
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
    method: "POST",
    path: "/api/v2/search/spending_by_award/",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "government.contracts.search",
    input: (asked) => ({
      body: {
        fields: DEFAULT_FIELDS,
        filters: {
          keywords: [String(asked.query)],
          award_type_codes: ["A", "B", "C", "D"],
        },
        limit: typeof asked.limit === "number" ? asked.limit : 10,
        page: 1,
      },
    }),
    output: ({ response }) => ({
      contracts: entries(
        at(response.body, "results"),
        (item) => ({
          award_id: textOf(at(item, "Award ID")),
          recipient: textOf(at(item, "Recipient Name")),
          amount_usd: num(at(item, "Award Amount")),
          agency: textOf(at(item, "Awarding Agency")),
          start_date: textOf(at(item, "Start Date")),
          end_date: textOf(at(item, "End Date")),
          description: textOf(at(item, "Description")),
        }),
        ["award_id", "recipient"],
      ),
    }),
  },
};

export const usaspending: ProviderDefinition = {
  name: "usaspending",
  hosts: [ORIGIN],
  meta: {
    title: "USASpending.gov",
    topics: ["economy", "papers"],
    kind: "data",
    logo,
    summary:
      "Official US federal procurement contracts, grants, and government spending awards.",
    homepage: "https://www.usaspending.gov/",
    documentation: "https://api.usaspending.gov/",
    ask: [
      {
        say: "Find recent US federal contracts related to artificial intelligence.",
        operation: "search-awards",
        sample: sampleOf(searchAwardsFixture, ["results"]),
        reply:
          "USASpending.gov returned federal contract awards matching artificial intelligence with award IDs, recipients, dollar amounts, and awarding agencies.",
      },
    ],
  },
  operations: [searchAwards],
};
