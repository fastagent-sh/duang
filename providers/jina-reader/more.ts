import {
  at,
  filled,
  type Json,
  type JsonSchema,
  type NoResultRule,
  type OperationDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { pagesOf } from "../serve";

// What Jina serves beyond reading a page, each at an address of its own: a search of the web
// (`s.jina.ai`), embeddings, reranking, classifying, document OCR and batch jobs of embeddings
// (`api.jina.ai`), and the cutting of a text into chunks (`segment.jina.ai`), which is free. The
// searches and the models need a key in an `Authorization` header; the list of models and the
// chunking need none.
//
// Checked against recorded responses (fixtures/, recorded with record.ts): `search` (`POST /`,
// where `respondWith: "no-content"` suppresses page fetching and bills a fixed 10,000 tokens, and
// a miss returns 422 `AssertionFailureError`), `embed`, `rerank`, `classify`, `transcribe` (which
// accepts `jina-ocr-v1` and splits `usage` into `prompt_tokens` and `completion_tokens`),
// `list-models`, `get-model` and `segment`. Batch endpoints remain unmetered and BYOK-only because
// jobs belong to a single account.
//
// Not here: DeepSearch (`deepsearch.jina.ai`), which answers as a stream that takes minutes; the
// download of a batch's output and errors, which are JSON Lines and not JSON; and Reader's options
// that hand over the team's own cookies, proxy, scripts or user agent.
const SEARCH = "https://s.jina.ai";
const API = "https://api.jina.ai";
const SEGMENT = "https://segment.jina.ai";

const SEARCH_NO_CONTENT_TOKENS = 10_000;
const SEARCH_DEFAULT_RESULTS = 5;
const HELD_PAGE_TOKENS = 200_000;
const IMAGE_TOKENS = 2_000;
const OCR_IMAGE_TOKENS = 4_096;
const OCR_MAX_PROMPT_TOKENS = 32_768;
const OCR_MAX_COMPLETION_TOKENS = 8_192;

const meta = (summary: string, description: string, notes?: string[]) => ({
  summary,
  description,
  ...(notes === undefined ? {} : { notes }),
});

/** Conservative token upper bound for one text or multimodal item. */
function itemTokens(value: Json | undefined): number {
  if (typeof value === "string") return Math.max(1, value.length);
  if (value !== undefined && value !== null && typeof value === "object")
    return Math.max(IMAGE_TOKENS, JSON.stringify(value).length);
  return 1;
}

function listTokens(value: Json | undefined): number {
  if (!Array.isArray(value)) return 0;
  let total = 0;
  for (const item of value) total += itemTokens(item);
  return total;
}

function ocrPromptTokens(messages: Json | undefined): number {
  if (!Array.isArray(messages)) return OCR_MAX_PROMPT_TOKENS;
  let total = 256;
  for (const message of messages) {
    const content = at(message, "content");
    if (typeof content === "string") {
      total += Math.max(1, content.length);
      continue;
    }
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      const kind = at(part, "type");
      if (kind === "image_url") {
        total += OCR_IMAGE_TOKENS;
      } else if (kind === "text") {
        const text = at(part, "text");
        total += typeof text === "string" ? Math.max(1, text.length) : 64;
      } else {
        total += itemTokens(part);
      }
    }
  }
  return Math.min(OCR_MAX_PROMPT_TOKENS, total);
}

const totalTokens = (response: { readonly body: Json }): number | null => {
  const tokens = at(response.body, "usage", "total_tokens");
  return typeof tokens === "number" ? tokens : null;
};

const SEARCH_USAGE: UsageDefinition = {
  meters: {
    tokens: {
      estimate: (input) => {
        if (at(input.body, "respondWith") === "no-content")
          return SEARCH_NO_CONTENT_TOKENS;
        const num = at(input.body, "num");
        const pages =
          typeof num === "number" && num > 0 ? num : SEARCH_DEFAULT_RESULTS;
        return Math.max(SEARCH_NO_CONTENT_TOKENS, pages * HELD_PAGE_TOKENS);
      },
      count: ({ response }) => {
        const tokens = at(response.body, "meta", "usage", "tokens");
        return typeof tokens === "number" ? tokens : null;
      },
    },
  },
};

const EMBED_USAGE: UsageDefinition = {
  meters: {
    tokens: {
      estimate: (input) => listTokens(at(input.body, "input")) + 64,
      count: ({ response }) => totalTokens(response),
    },
  },
};

const RERANK_USAGE: UsageDefinition = {
  meters: {
    tokens: {
      estimate: (input) => {
        const query = itemTokens(at(input.body, "query"));
        const docs = at(input.body, "documents");
        if (!Array.isArray(docs)) return query + 128;
        let total = 0;
        for (const doc of docs) total += itemTokens(doc) + query + 128;
        return total;
      },
      count: ({ response }) => totalTokens(response),
    },
  },
};

const CLASSIFY_USAGE: UsageDefinition = {
  meters: {
    tokens: {
      estimate: (input) => {
        const labels = listTokens(at(input.body, "labels"));
        const inputs = at(input.body, "input");
        if (!Array.isArray(inputs)) return labels + 64;
        let total = 0;
        for (const item of inputs) total += itemTokens(item) + labels + 64;
        return total;
      },
      count: ({ response }) => totalTokens(response),
    },
  },
};

const TRANSCRIBE_USAGE: UsageDefinition = {
  meters: {
    prompt_tokens: {
      // A caller-supplied output schema can also consume prompt tokens. Reserve the
      // full prompt allowance instead of guessing its tokenized size.
      estimate: (input) =>
        at(input.body, "response_format", "json_schema") === undefined
          ? ocrPromptTokens(at(input.body, "messages"))
          : OCR_MAX_PROMPT_TOKENS,
      count: ({ response }) => {
        const tokens = at(response.body, "usage", "prompt_tokens");
        return typeof tokens === "number" ? tokens : null;
      },
    },
    completion_tokens: {
      estimate: (input) => {
        const limit = at(input.body, "max_completion_tokens");
        return typeof limit === "number" && limit > 0
          ? Math.min(OCR_MAX_COMPLETION_TOKENS, limit)
          : OCR_MAX_COMPLETION_TOKENS;
      },
      count: ({ response }) => {
        const tokens = at(response.body, "usage", "completion_tokens");
        return typeof tokens === "number" ? tokens : null;
      },
    },
  },
};

/** Jina Search returns 422 AssertionFailureError (status 42206) or an empty 200 `data` on a miss. */
const searchNoResult: NoResultRule = {
  when: ({ response }) =>
    (response.status === 200 &&
      at(response.body, "data") !== undefined &&
      !filled(at(response.body, "data"))) ||
    (response.status === 422 &&
      at(response.body, "name") === "AssertionFailureError"),
};

// --- Reading a page ------------------------------------------------------------------------------

/** The input of reading a page. */
export const readProperties: Record<string, JsonSchema> = {
  url: { type: "string", pattern: "^https?://[^\\s]{1,2000}$" },
  respondWith: { enum: ["content", "markdown", "html", "text"] },
  targetSelector: { type: "string", minLength: 1, maxLength: 500 },
  waitForSelector: { type: "string", minLength: 1, maxLength: 500 },
  removeSelector: { type: "string", minLength: 1, maxLength: 500 },
  retainLinks: { enum: ["none", "all", "text"] },
  retainImages: { enum: ["none", "all", "alt", "all_p", "alt_p"] },
  withLinksSummary: { type: "boolean" },
  withImagesSummary: { type: "boolean" },
  withGeneratedAlt: { type: "boolean" },
  withIframe: { type: "boolean" },
  withShadowDom: { type: "boolean" },
  removeOverlay: { type: "boolean" },
  noCache: { type: "boolean" },
  timeout: { type: "integer", minimum: 1, maximum: 180 },
  locale: { type: "string", pattern: "^[a-z]{2}(-[A-Z]{2})?$" },
  tokenBudget: { type: "integer", minimum: 1 },
  engine: { enum: ["auto", "browser", "curl", "cf-browser-rendering"] },
};
export const readNotes = [
  "`respondWith` is the form of `content`: `markdown` (the default), `text`, `html`. `targetSelector`, `waitForSelector` and `removeSelector` are CSS selectors: read only that part, wait for it, drop it.",
  "`withLinksSummary` and `withImagesSummary` add the page's links and images as lists; `retainLinks` and `retainImages` say how they stay in the text. `noCache` reads the page afresh, `timeout` is in seconds and `engine` picks how it is rendered.",
];

// --- Search --------------------------------------------------------------------------------------

const search: OperationDefinition = {
  name: "search",
  meta: meta(
    "Search the web and get each result as clean markdown.",
    "Returns `data`, the results of a web search for `q`: each with its `title`, `url`, `description` and, unless `respondWith` is `no-content`, the page's `content` as markdown, read the way `read` reads it. `num` is how many (up to 20). `gl` and `hl` are the country and language, `location` a place, `site` limits to one site, `type` is `web`, `images` or `news`, and `provider` the engine behind it (`google`, `bing`). `page` is the page of results.",
    [
      "Each result's content is read and counted against the key's tokens, so `respondWith` `no-content` is the cheap way to get only titles and addresses.",
      "A search that finds nothing is not an error: the call ends with no result.",
    ],
  ),
  examples: [
    { input: { body: { q: "cloudflare workers pricing", num: 3 } } },
    {
      input: {
        body: {
          q: "jina reader",
          num: 5,
          site: "github.com",
          respondWith: "no-content",
        },
      },
    },
  ],
  effect: "read",
  usage: SEARCH_USAGE,
  input: parameters({
    body: {
      type: "object",
      properties: {
        q: { type: "string", minLength: 1, maxLength: 500 },
        num: { type: "integer", minimum: 1, maximum: 20 },
        page: { type: "integer", minimum: 1 },
        gl: { type: "string", pattern: "^[a-z]{2}$" },
        hl: { type: "string", pattern: "^[a-z]{2}$" },
        location: { type: "string", minLength: 1, maxLength: 200 },
        site: { type: "string", minLength: 1, maxLength: 200 },
        type: { enum: ["web", "images", "news"] },
        provider: { enum: ["google", "bing", "reader"] },
        respondWith: {
          enum: ["content", "markdown", "text", "html", "no-content"],
        },
      },
      required: ["q"],
    },
  }),
  // The page's content is left out: the capability gives addresses, titles and the description.
  capability: {
    name: "web.search",
    input: (asked) => ({
      body: {
        q: asked.query,
        ...(asked.limit === undefined ? {} : { num: asked.limit }),
        respondWith: "no-content",
      },
    }),
    output: ({ response }) => ({
      results: pagesOf(at(response.body, "data"), {
        url: "url",
        title: "title",
        snippet: ["description"],
      }),
    }),
  },
  noResult: searchNoResult,
  output: {
    type: "object",
    properties: { data: { type: "array" } },
    required: ["data"],
  },
  request: {
    baseUrl: SEARCH,
    method: "POST",
    path: "/",
  },
};

// --- Embeddings, reranking, classifying ---------------------------------------------------------

const modelName = {
  type: "string",
  pattern: "^[A-Za-z0-9._/-]{1,100}$",
} as const;
const items = { type: "array", minItems: 1, maxItems: 2048 } as const;
const embeddingType = {
  enum: ["float", "base64", "binary", "ubinary"],
} as const;

const embed: OperationDefinition = {
  name: "embed",
  meta: meta(
    "Turn text, images or PDFs into vectors for search and comparison.",
    'Returns `data`, one `embedding` (a list of numbers, or a string for `base64`) for each item of `input`, in order, and `usage.total_tokens`. `model` is the model: `jina-embeddings-v5-text-small` and `-nano`, `jina-embeddings-v4` (text and images), `jina-embeddings-v3`, `jina-clip-v2`, `jina-code-embeddings-1.5b` and the rest `list-models` names. `input` is a list of texts, or of objects such as `{"text": "..."}` or `{"image": "<url or base64>"}` for a model that takes them. `task` says what the vectors are for (`retrieval.query`, `retrieval.passage`, `text-matching`, `classification`, `separation`), `dimensions` shortens them, and `late_chunking` embeds the items as one document.',
    [
      "Which of `task`, `dimensions`, `normalized`, `late_chunking`, `truncate` and `embedding_type` a model takes differs by model; one that it does not take is a 422 that says so.",
      "It is charged by the token, to the team's own Jina key.",
    ],
  ),
  examples: [
    {
      input: {
        body: {
          model: "jina-embeddings-v3",
          task: "retrieval.passage",
          input: ["Organic skincare for sensitive skin", "Bio-Hautpflege"],
        },
      },
    },
  ],
  effect: "read",
  usage: EMBED_USAGE,
  input: parameters({
    body: {
      type: "object",
      properties: {
        model: modelName,
        input: items,
        task: { type: "string", pattern: "^[a-z.-]{1,40}$" },
        dimensions: { type: "integer", minimum: 1, maximum: 8192 },
        normalized: { type: "boolean" },
        embedding_type: embeddingType,
        truncate: { type: "boolean" },
        late_chunking: { type: "boolean" },
        return_multivector: { type: "boolean" },
        input_type: { enum: ["document", "query"] },
      },
      required: ["model", "input"],
    },
  }),
  output: {
    type: "object",
    properties: { data: { type: "array" } },
    required: ["data"],
  },
  request: {
    baseUrl: API,
    method: "POST",
    path: "/v1/embeddings",
  },
};

const rerank: OperationDefinition = {
  name: "rerank",
  meta: meta(
    "Order documents by how well they answer a query.",
    "Returns `results`, the `documents` ordered by `relevance_score` (best first), each with the `index` it had in the request, its `relevance_score` and, with `return_documents`, the `document` itself. `query` and `documents` are texts (or objects for `jina-reranker-m0`, which reads images). `model` is `jina-reranker-v3`, `jina-reranker-m0`, `jina-reranker-v2-base-multilingual` and the rest `list-models` names. `top_n` keeps the best few.",
    ["It is charged by the token, to the team's own Jina key."],
  ),
  examples: [
    {
      input: {
        body: {
          model: "jina-reranker-v3",
          query: "How to reset a password",
          documents: ["Reset your password in settings.", "Our pricing plans."],
          top_n: 1,
        },
      },
    },
  ],
  effect: "read",
  usage: RERANK_USAGE,
  input: parameters({
    body: {
      type: "object",
      properties: {
        model: modelName,
        query: { anyOf: [{ type: "string" }, { type: "object" }] },
        documents: { ...items, maxItems: 2048 },
        top_n: { type: "integer", minimum: 1 },
        return_documents: { type: "boolean" },
        max_doc_length: { type: "integer", minimum: 1 },
        return_embeddings: { type: "boolean" },
      },
      required: ["model", "query", "documents"],
    },
  }),
  output: {
    type: "object",
    properties: { results: { type: "array" } },
    required: ["results"],
  },
  request: {
    baseUrl: API,
    method: "POST",
    path: "/v1/rerank",
  },
};

const classify: OperationDefinition = {
  name: "classify",
  meta: meta(
    "Sort texts or images into labels that are given, with no training.",
    "Returns `data`, one entry for each item of `input` with its best `prediction` (a label) and a `score` for each label in `predictions`. `labels` are the classes to choose from. `model` is an embedding model (`jina-embeddings-v3`, `jina-clip-v2`). It is zero-shot: the labels are written in words and nothing is trained.",
    ["It is charged by the token, to the team's own Jina key."],
  ),
  examples: [
    {
      input: {
        body: {
          model: "jina-embeddings-v3",
          input: ["The battery lasts all day", "The screen cracked at once"],
          labels: ["praise", "complaint"],
        },
      },
    },
  ],
  effect: "read",
  usage: CLASSIFY_USAGE,
  input: parameters({
    body: {
      type: "object",
      properties: {
        model: modelName,
        input: items,
        labels: {
          type: "array",
          minItems: 1,
          maxItems: 256,
          items: { type: "string" },
        },
      },
      required: ["model", "input", "labels"],
    },
  }),
  output: {
    type: "object",
    properties: { data: { type: "array" } },
    required: ["data"],
  },
  request: {
    baseUrl: API,
    method: "POST",
    path: "/v1/classify",
  },
};

const transcribe: OperationDefinition = {
  name: "transcribe",
  meta: meta(
    "Read the text of a document image.",
    'Returns `choices[0].message.content`, the text of the page that was sent, as an OpenAI-style chat completion. `messages` carry the page as an `image_url` content part (`[{"role": "user", "content": [{"type": "image_url", "image_url": {"url": "<url or data URL>"}}]}]`), and `model` is `jina-ocr-v1`. `response_format` with a `json_schema` makes the reply a JSON that follows the schema. It does not stream.',
    ["It is charged by prompt and completion tokens."],
  ),
  examples: [
    {
      input: {
        body: {
          model: "jina-ocr-v1",
          stream: false,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image_url",
                  image_url: { url: "https://example.com/page.png" },
                },
              ],
            },
          ],
        },
      },
    },
  ],
  effect: "read",
  usage: TRANSCRIBE_USAGE,
  costIndependentBodyFields: ["response_format"],
  input: parameters({
    body: {
      type: "object",
      properties: {
        model: modelName,
        messages: {
          type: "array",
          minItems: 1,
          maxItems: 20,
          items: {
            type: "object",
            properties: {
              role: { type: "string" },
              content: {
                oneOf: [
                  { type: "string" },
                  {
                    type: "array",
                    items: {
                      oneOf: [
                        {
                          type: "object",
                          properties: {
                            type: { const: "text" },
                            text: { type: "string" },
                          },
                          required: ["type", "text"],
                        },
                        {
                          type: "object",
                          properties: {
                            type: { const: "image_url" },
                            image_url: {
                              type: "object",
                              properties: { url: { type: "string" } },
                              required: ["url"],
                            },
                          },
                          required: ["type", "image_url"],
                        },
                      ],
                    },
                  },
                ],
              },
            },
            required: ["role", "content"],
          },
        },
        max_completion_tokens: { type: "integer", minimum: 1 },
        temperature: { type: "number", minimum: 0, maximum: 2 },
        seed: { type: "integer" },
        response_format: {
          type: "object",
          properties: {
            type: { enum: ["text", "json_object", "json_schema"] },
            json_schema: { type: "object" },
          },
          additionalProperties: false,
        },
        // The answer is read as one JSON, so it is never a stream.
        stream: { const: false },
      },
      required: ["model", "messages", "stream"],
    },
  }),
  output: {
    type: "object",
    properties: { choices: { type: "array" } },
    required: ["choices"],
  },
  request: {
    baseUrl: API,
    method: "POST",
    path: "/v1/chat/completions",
  },
};

// --- Batch embeddings ----------------------------------------------------------------------------

const batchId = { type: "string", pattern: "^[A-Za-z0-9_-]{1,100}$" } as const;

const batchEmbed: OperationDefinition = {
  name: "batch-embed",
  meta: meta(
    "Start a job that embeds many texts, to collect later.",
    "Starts a batch job that embeds `input` (a list of texts) or the JSON Lines file at `input_url`, with `model` (`jina-embeddings-v5-text-small` or `-nano`), and returns the job with its `id` and `status`. Read it with `batch-status`. `webhook_url` is told when it is done. A batch is cheaper than the same texts embedded one call at a time, and is for sets too large to wait for.",
    [
      "It creates a job that is charged by the token, to the team's own Jina key.",
    ],
  ),
  examples: [
    {
      input: {
        body: {
          model: "jina-embeddings-v5-text-small",
          input: ["first text", "second text"],
        },
      },
    },
  ],
  effect: "write",
  input: parameters({
    body: {
      type: "object",
      properties: {
        model: {
          enum: [
            "jina-embeddings-v5-text-nano",
            "jina-embeddings-v5-text-small",
          ],
        },
        input: {
          type: "array",
          minItems: 1,
          maxItems: 100000,
          items: { type: "string" },
        },
        input_url: { type: "string", pattern: "^https://[^\\s]{1,2000}$" },
        task: { type: "string", pattern: "^[a-z.-]{1,40}$" },
        dimensions: { type: "integer", minimum: 1, maximum: 8192 },
        normalized: { type: "boolean" },
        webhook_url: { type: "string", pattern: "^https://[^\\s]{1,2000}$" },
      },
      required: ["model"],
    },
  }),
  request: {
    baseUrl: API,
    method: "POST",
    path: "/v1/batch/embeddings",
  },
};

const batchStatus: OperationDefinition = {
  name: "batch-status",
  meta: meta(
    "How a batch job is doing.",
    "Returns the batch job `batch_id`: its `status`, its progress and when it began and ended. Its results are downloaded from the address in the answer, which is a JSON Lines file that duang does not return.",
  ),
  examples: [{ input: { path: { batch_id: "batch_abc123" } } }],
  effect: "read",
  input: parameters({ path: { batch_id: batchId } }),
  request: {
    baseUrl: API,
    method: "GET",
    path: "/v1/batch/{batch_id}",
  },
};

const batchCancel: OperationDefinition = {
  name: "batch-cancel",
  meta: meta(
    "Cancel a batch job that has not finished.",
    "Cancels the batch job `batch_id`. What was embedded before it stopped is charged.",
  ),
  examples: [{ input: { path: { batch_id: "batch_abc123" } } }],
  effect: "write",
  input: parameters({ path: { batch_id: batchId } }),
  request: {
    baseUrl: API,
    method: "DELETE",
    path: "/v1/batch/{batch_id}",
  },
};

const batchList: OperationDefinition = {
  name: "batch-list",
  meta: meta(
    "The team's batch jobs.",
    "Returns the batch jobs of the key, newest first, each as `batch-status` gives it. `limit` is how many.",
  ),
  examples: [{ input: { query: { limit: 10 } } }],
  effect: "read",
  input: parameters({
    query: { limit: { type: "integer", minimum: 1, maximum: 100 } },
  }),
  request: {
    baseUrl: API,
    method: "GET",
    path: "/v1/batches",
  },
};

// --- Without a key -------------------------------------------------------------------------------

const listModels: OperationDefinition = {
  name: "list-models",
  meta: meta(
    "Jina's models, with what each takes and gives.",
    "Returns `data`, the models, each with its `id` (`jina-ai/jina-embeddings-v3`), `name`, `input_modalities` and `output_modalities` (`text`, `image`, `embeddings`), `created`, and what it costs and its limits. The model name that `embed`, `rerank` and `classify` take is the `id` without `jina-ai/`.",
  ),
  examples: [{ input: {} }],
  effect: "read",
  anonymous: true,
  input: { type: "object", properties: {}, additionalProperties: false },
  output: {
    type: "object",
    properties: { data: { type: "array" } },
    required: ["data"],
  },
  request: { baseUrl: API, method: "GET", path: "/v1/models" },
};

const getModel: OperationDefinition = {
  name: "get-model",
  meta: meta(
    "One of Jina's models, in full.",
    "Returns the model `model_id`, such as `jina-embeddings-v3`: what it takes and gives, its dimensions and context length, its price and its Hugging Face id.",
  ),
  examples: [{ input: { path: { model_id: "jina-embeddings-v3" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: { model_id: { type: "string", pattern: "^[A-Za-z0-9._-]{1,100}$" } },
  }),
  output: {
    type: "object",
    properties: { id: { type: "string" } },
    required: ["id"],
  },
  request: {
    baseUrl: API,
    method: "GET",
    path: "/v1/models/{model_id}",
  },
};

const segment: OperationDefinition = {
  name: "segment",
  meta: meta(
    "Count a text's tokens, and cut it into chunks at sentence and paragraph breaks.",
    "Returns `num_tokens`, `num_chunks`, `chunk_positions` and, with `return_chunks`, `chunks`: the text cut where its structure allows, none longer than `max_chunk_length` tokens, which is how a long text is prepared for embedding. `return_tokens` also lists the tokens. `tokenizer` is `cl100k_base` (the default), `o200k_base`, `p50k_base`, `r50k_base`, `p50k_edit` or `gpt2`. `head` and `tail` return only the first or last that many tokens. `content` is up to 64 KB. It is free.",
  ),
  examples: [
    {
      input: {
        body: {
          content: "Hello world. This is a test. Another sentence here.",
          max_chunk_length: 20,
          return_chunks: true,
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
        content: { type: "string", minLength: 1, maxLength: 65536 },
        tokenizer: {
          enum: [
            "cl100k_base",
            "o200k_base",
            "p50k_base",
            "r50k_base",
            "p50k_edit",
            "gpt2",
          ],
        },
        return_tokens: { type: "boolean" },
        return_chunks: { type: "boolean" },
        max_chunk_length: { type: "integer", minimum: 1 },
        head: { type: "integer", minimum: 1 },
        tail: { type: "integer", minimum: 1 },
      },
      required: ["content"],
    },
  }),
  output: {
    type: "object",
    properties: { num_tokens: { type: "integer" } },
    required: ["num_tokens"],
  },
  request: {
    baseUrl: SEGMENT,
    method: "POST",
    path: "/",
  },
};

export const keyed: readonly OperationDefinition[] = [
  search,
  embed,
  rerank,
  classify,
  transcribe,
  batchEmbed,
  batchStatus,
  batchCancel,
  batchList,
];

export const open: readonly OperationDefinition[] = [
  listModels,
  getModel,
  segment,
];
