import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, textOf, wholeOf } from "../serve";
import searchModelsFixture from "./fixtures/search-models.json" with {
  type: "json",
};
import { logo } from "./logo";

// Hugging Face Hub API (`huggingface.co/api/models`) exposes public open-weight model search,
// download counts, likes, and pipeline tags with no API key required (`anonymous`).

const ORIGIN = "https://huggingface.co";

const searchModels: OperationDefinition = {
  name: "search-models",
  meta: {
    summary: "Search open-weight AI models on Hugging Face Hub",
    description:
      "Queries `huggingface.co/api/models` by search keyword, sort field (`downloads`, `likes`, `lastModified`), and limit.",
  },
  examples: [
    {
      input: {
        query: { search: "qwen", limit: 3, sort: "downloads", direction: -1 },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      search: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
      sort: { type: "string" },
      direction: { type: "integer", enum: [-1, 1] },
      pipeline_tag: { type: "string" },
    },
  }),
  output: {
    type: "array",
    items: {
      type: "object",
      properties: {
        id: { type: "string" },
      },
      required: ["id"],
    },
  },
  noResult: {
    when: ({ response }) =>
      response.status === 200 &&
      Array.isArray(response.body) &&
      response.body.length === 0,
  },
  request: {
    method: "GET",
    path: "/api/models",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "ai.models.search",
    input: (asked) => ({
      query: {
        search: String(asked.query),
        limit: typeof asked.limit === "number" ? asked.limit : 10,
        sort: "downloads",
        direction: -1,
      },
    }),
    output: ({ response }) => ({
      models: entries(
        response.body,
        (item) => {
          const id = textOf(at(item, "id")) ?? textOf(at(item, "modelId"));
          return {
            id,
            name: id,
            task: textOf(at(item, "pipeline_tag")),
            downloads: wholeOf(at(item, "downloads")),
            likes: wholeOf(at(item, "likes")),
            ...(id === undefined
              ? {}
              : { url: `https://huggingface.co/${id}` }),
          };
        },
        ["id"],
      ),
    }),
  },
};

export const huggingface: ProviderDefinition = {
  name: "huggingface",
  hosts: [ORIGIN],
  meta: {
    title: "Hugging Face Hub",
    topics: ["code"],
    kind: "data",
    logo,
    summary:
      "Public AI model hub: search open-weight models by name, pipeline task, downloads, and likes.",
    homepage: "https://huggingface.co/",
    documentation: "https://huggingface.co/docs/hub/api",
    ask: [
      {
        say: "Find the most downloaded Qwen models on Hugging Face.",
        operation: "search-models",
        sample: sampleOf(searchModelsFixture),
        reply:
          "Top Qwen models on Hugging Face ranked by downloads with pipeline tags and like counts.",
      },
    ],
  },
  operations: [searchModels],
};
