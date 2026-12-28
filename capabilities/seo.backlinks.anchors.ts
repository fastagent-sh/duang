import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists a target's backlink anchor texts has in common: target domain/URL
// and optional limit in, and anchor phrases with backlink and referring-domain counts out.
export const seoBacklinksAnchors: CapabilityDefinition = {
  name: "seo.backlinks.anchors",
  meta: {
    title: "List backlink anchor texts",
    topics: ["seo"],
    subject: "seo",
    summary:
      "Inspect the anchor text profile pointing to a domain or URL with backlink and referring-domain counts.",
    description:
      "Asks the providers that serve it, one after another, for anchor texts used in external links pointing to `target`, up to `limit` anchors (20 unless another is given). Returns `anchors`, each with `anchor`, and where available `backlinks`, `referring_domains` and `rank`.",
    notes: [
      "Pair with `seo.backlinks.summary` and `seo.backlinks.domains` for full link-profile audits.",
    ],
  },
  input: {
    type: "object",
    properties: {
      target: { type: "string", minLength: 3 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    required: ["target"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      anchors: {
        type: "array",
        items: {
          type: "object",
          properties: {
            anchor: { type: "string" },
            backlinks: { type: "integer" },
            referring_domains: { type: "integer" },
            rank: { type: "integer" },
          },
          required: ["anchor"],
        },
      },
    },
    required: ["anchors"],
  },
  examples: [{ input: { target: "dataforseo.com", limit: 10 } }],
};
