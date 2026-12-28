import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that detects a company's technology stack has in common: a domain in, and
// the detected technologies out with their category, confidence, and observation counts.
export const companiesTechnographics: CapabilityDefinition = {
  name: "companies.technographics",
  meta: {
    title: "Get a company's technology stack",
    topics: ["gtm"],
    subject: "companies",
    summary:
      "Technologies and tools used by a company, inferred from hiring and web signals.",
    description:
      "Asks the providers that serve it, one after another, for the technologies detected at the company with this `domain` (such as `stripe.com`), up to `limit` technologies (20 unless another is given). Returns `technologies`, each with `name` and, where the provider says them, `slug`, `category`, `confidence`, `jobs`, `first_seen` and `last_seen`. A domain with no detected stack ends with no result.",
    notes: [
      "Detection signals come from job postings and public infrastructure, so internal tools may be omitted.",
    ],
  },
  input: {
    type: "object",
    properties: {
      domain: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    required: ["domain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      technologies: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            slug: { type: "string" },
            category: { type: "string" },
            confidence: { type: "string" },
            jobs: { type: "integer" },
            first_seen: { type: "string" },
            last_seen: { type: "string" },
          },
          required: ["name"],
        },
      },
    },
    required: ["technologies"],
  },
  examples: [
    { input: { domain: "stripe.com" } },
    { input: { domain: "linear.app", limit: 10 } },
  ],
};
