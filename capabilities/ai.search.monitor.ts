import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that monitors how AI search assistants answer a prompt has in common: a
// prompt and country in, and the assistant's answer text plus its cited sources out.
export const aiSearchMonitor: CapabilityDefinition = {
  name: "ai.search.monitor",
  meta: {
    title: "Monitor an AI search answer",
    topics: ["seo", "analytics"],
    subject: "ai-search",
    summary:
      "Ask an AI search assistant a prompt and capture its answer text and cited sources.",
    description:
      "Asks the providers that serve it, one after another, to run `prompt` against a live AI search assistant (such as ChatGPT) in `country` (`US` unless another two-letter code is given). Returns `text` (the full answer) and `sources` (cited URLs and labels where the assistant included them). Used to audit brand visibility and citations in AI search.",
    notes: [
      "AI search responses are non-deterministic and vary by country and time.",
    ],
  },
  input: {
    type: "object",
    properties: {
      prompt: { type: "string", minLength: 1 },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
    },
    required: ["prompt"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      text: { type: "string" },
      sources: {
        type: "array",
        items: {
          type: "object",
          properties: {
            url: { type: "string" },
            label: { type: "string" },
            position: { type: "integer" },
          },
          required: ["url"],
        },
      },
    },
    required: ["text"],
  },
  examples: [
    { input: { prompt: "best CRM for startups" } },
    { input: { prompt: "top cloud databases", country: "GB" } },
  ],
};
