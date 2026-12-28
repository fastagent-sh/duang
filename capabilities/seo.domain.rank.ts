import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every global website popularity / domain rank provider has in common: a domain in, and its
// latest global popularity rank plus recent daily rank history out.
export const seoDomainRank: CapabilityDefinition = {
  name: "seo.domain.rank",
  meta: {
    title: "Get global domain popularity rank",
    topics: ["seo", "web"],
    subject: "seo",
    summary:
      "Look up a website's global cross-channel popularity rank and recent daily rank history (Tranco).",
    description:
      "Asks the domain ranking providers that serve it for the global popularity rank of `domain` (without `https://` or `www.`). Returns `domain`, `latest_rank`, `latest_date`, and `history` (recent daily `{ date, rank }` points). A domain outside the global top list ends with no result.",
    notes: [
      "Tranco aggregates multiple cross-channel web popularity lists (beyond Google organic search alone).",
      "Pair with `seo.domain.traffic` and `seo.backlinks.summary` for complete domain sizing.",
    ],
  },
  input: {
    type: "object",
    properties: {
      domain: { type: "string", minLength: 3 },
    },
    required: ["domain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      domain: { type: "string" },
      latest_rank: { type: "integer" },
      latest_date: { type: "string" },
      history: {
        type: "array",
        items: {
          type: "object",
          properties: {
            date: { type: "string" },
            rank: { type: "integer" },
          },
          required: ["date", "rank"],
        },
      },
    },
    required: ["domain", "latest_rank", "history"],
  },
  examples: [{ input: { domain: "stripe.com" } }],
};
