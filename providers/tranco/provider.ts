import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, textOf, wholeOf } from "../serve";
import domainRankFixture from "./fixtures/domain-rank.json" with {
  type: "json",
};
import { logo } from "./logo";

// Tranco (tranco-list.eu) is a research-grade cross-channel web popularity ranking aggregating
// multiple global top-site lists. Its domain rank API is public, free, and anonymous (`anonymous`).

const ORIGIN = "https://tranco-list.eu";

function normalizeDomain(raw: unknown): string {
  return String(raw)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
}

const getDomainRank: OperationDefinition = {
  name: "get-domain-rank",
  meta: {
    summary: "Get a domain's global Tranco popularity rank history",
    description:
      "Retrieves recent daily global popularity ranks for `domain` from `tranco-list.eu/api/ranks/domain/{domain}`. Returns `no_result` when the domain is not ranked in the Tranco top list.",
  },
  examples: [{ input: { path: { domain: "stripe.com" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      domain: { type: "string", minLength: 3 },
    },
  }),
  output: {
    type: "object",
    properties: {
      ranks: { type: "array" },
    },
    required: ["ranks"],
  },
  noResult: {
    when: ({ response }) => {
      const ranks = at(response.body, "ranks");
      return (
        response.status === 404 ||
        (response.status === 200 && Array.isArray(ranks) && ranks.length === 0)
      );
    },
  },
  request: {
    method: "GET",
    path: "/api/ranks/domain/{domain}",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "seo.domain.rank",
    input: (asked) => ({ path: { domain: normalizeDomain(asked.domain) } }),
    output: ({ input, response }) => {
      const history = entries(
        at(response.body, "ranks"),
        (entry) => ({
          date: textOf(at(entry, "date")),
          rank: wholeOf(at(entry, "rank")),
        }),
        ["date", "rank"],
      );
      const latestRank = wholeOf(at(response.body, "ranks", 0, "rank")) ?? 0;
      const latestDate = textOf(at(response.body, "ranks", 0, "date"));
      return {
        domain: normalizeDomain(input.domain),
        latest_rank: latestRank,
        ...(latestDate === undefined ? {} : { latest_date: latestDate }),
        history,
      };
    },
  },
};

export const tranco: ProviderDefinition = {
  name: "tranco",
  hosts: [ORIGIN],
  meta: {
    title: "Tranco",
    topics: ["seo", "web"],
    kind: "data",
    logo,
    summary:
      "Research-grade global website popularity rankings aggregated across multiple web traffic lists.",
    homepage: "https://tranco-list.eu/",
    documentation: "https://tranco-list.eu/api_documentation",
    ask: [
      {
        say: "What is stripe.com's global Tranco popularity rank?",
        operation: "get-domain-rank",
        sample: sampleOf(domainRankFixture, ["ranks"]),
        reply:
          "`stripe.com` global Tranco popularity rank with recent daily ranking history.",
      },
    ],
  },
  operations: [getDomainRank],
};
