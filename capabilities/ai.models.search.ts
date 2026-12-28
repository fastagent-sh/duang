import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every AI model directory has in common: a model search query and optional limit in, and
// matching model cards with id, name, downloads/likes, context length, and token pricing out.
export const aiModelsSearch: CapabilityDefinition = {
  name: "ai.models.search",
  meta: {
    title: "Search AI models & pricing",
    topics: ["code"],
    subject: "ai-models",
    summary:
      "Search open-weight and hosted AI models (Hugging Face, OpenRouter) with downloads, context length, and token pricing.",
    description:
      "Asks the model directory providers that serve it for AI models matching `query` (such as `qwen`, `claude`, `llama`, or `gpt`), up to `limit` results where supported. Returns `models`, each with `id`, and where available `name`, `task`, `downloads`, `likes`, `context_length`, `prompt_price_per_token`, `completion_price_per_token` and `url`. A query that matches no model ends with no result.",
    notes: [
      "Hugging Face returns open-weight hub models ranked by downloads; OpenRouter returns hosted API models with context lengths and per-token pricing.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      models: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            task: { type: "string" },
            downloads: { type: "integer" },
            likes: { type: "integer" },
            context_length: { type: "integer" },
            prompt_price_per_token: { type: "number" },
            completion_price_per_token: { type: "number" },
            url: { type: "string" },
          },
          required: ["id"],
        },
      },
    },
    required: ["models"],
  },
  examples: [
    { input: { query: "qwen", limit: 3 } },
    { input: { query: "claude", limit: 5 } },
  ],
};
