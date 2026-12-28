import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, listOf, textOf, wholeOf } from "../serve";
import listModelsFixture from "./fixtures/list-models.json" with {
  type: "json",
};
import { logo } from "./logo";

// OpenRouter exposes its full public catalog of hosted AI models (`openrouter.ai/api/v1/models`)
// with context lengths and exact per-token prompt/completion USD prices anonymously (`anonymous`).

const ORIGIN = "https://openrouter.ai";

function parsePrice(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

const listModels: OperationDefinition = {
  name: "list-models",
  meta: {
    summary: "List hosted AI models with context lengths and per-token pricing",
    description:
      "Fetches the public OpenRouter model directory (`openrouter.ai/api/v1/models`), including model IDs, names, context lengths, and exact USD per-token prompt and completion prices.",
  },
  examples: [{ input: {} }],
  effect: "read",
  anonymous: true,
  input: parameters({}),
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
        response.status === 200 && Array.isArray(data) && data.length === 0
      );
    },
  },
  request: {
    method: "GET",
    path: "/api/v1/models",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "ai.models.search",
    input: () => ({}),
    output: ({ input, response }) => {
      const q = String(input.query).trim().toLowerCase();
      const filtered = listOf(at(response.body, "data")).filter((item) => {
        const id = (textOf(at(item, "id")) ?? "").toLowerCase();
        const name = (textOf(at(item, "name")) ?? "").toLowerCase();
        return id.includes(q) || name.includes(q);
      });
      return {
        models: entries(
          filtered,
          (item) => {
            const id = textOf(at(item, "id"));
            const promptPrice = parsePrice(
              textOf(at(item, "pricing", "prompt")),
            );
            const completionPrice = parsePrice(
              textOf(at(item, "pricing", "completion")),
            );
            return {
              id,
              name: textOf(at(item, "name")),
              task: textOf(at(item, "architecture", "modality")),
              context_length: wholeOf(at(item, "context_length")),
              ...(promptPrice === undefined
                ? {}
                : { prompt_price_per_token: promptPrice }),
              ...(completionPrice === undefined
                ? {}
                : { completion_price_per_token: completionPrice }),
              ...(id === undefined
                ? {}
                : { url: `https://openrouter.ai/${id}` }),
            };
          },
          ["id"],
        ),
      };
    },
  },
};

export const openrouter: ProviderDefinition = {
  name: "openrouter",
  hosts: [ORIGIN],
  meta: {
    title: "OpenRouter Models",
    topics: ["code"],
    kind: "data",
    logo,
    summary:
      "Public AI model catalog with context windows, modalities, and exact per-token USD pricing across frontier and open models.",
    homepage: "https://openrouter.ai/",
    documentation:
      "https://openrouter.ai/docs/api-reference/list-available-models",
    ask: [
      {
        say: "List available AI models and token pricing on OpenRouter.",
        operation: "list-models",
        sample: sampleOf(listModelsFixture, ["data"]),
        reply:
          "OpenRouter model catalog with model IDs, context lengths, and prompt/completion USD pricing.",
      },
    ],
  },
  operations: [listModels],
};
