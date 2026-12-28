// Writes the operations of providers/octen from the OpenAPI document that Octen publishes for its
// API.
//
//   bun providers/octen/generate.ts && bunx biome check --write providers/octen
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. The document lists two security schemes for each
// request, one of which (`...NoPayment`) is for the operations that a key without a payment method
// may call, and both are the same key, sent as a bearer token. The searches, the extraction, the
// embeddings, the answer and the chat are POST requests that only read. Generating an image or a
// video, a grounded generation, a deep research and a search agent start work that is paid for and
// is read later, so they are writes.
import { generateApp } from "../generate-app";

const WRITES = new Set([
  "images-generations",
  "post-video",
  "post-grounded-generation",
  "deep-research",
  "post-search-agent",
]);

await generateApp({
  provider: "octen",
  source: "Octen API OpenAPI Spec",
  url: "https://docs.octen.ai/api-reference/openapi.json",
  // The answer counts the tokens of a model, which a credential is not found by name in.
  keep: (found) => found.path === "/answer",
  examples: {
    search: { body: { query: "latest advances in solid-state batteries" } },
    answer: {
      body: {
        messages: [
          { role: "user", content: "Who are the major players in AI chips?" },
        ],
      },
    },
  },
  read: (name) => !WRITES.has(name),
  refuse: (found) =>
    found.name === "get-video"
      ? "It downloads a video, which is not a request and an answer"
      : found.path === "/v1/chat/completions" || found.path === "/v1/messages"
        ? "It relays a call to a language model, which is not web data"
        : undefined,
  group: (found) => {
    const path = found.path;
    if (/(?:\/|-)search$/.test(path)) return "Search";
    if (/^\/(extract|embedding|vl-embedding)$/.test(path))
      return "Extract and embeddings";
    if (/^\/v1\/(images|videos|grounded-generation)/.test(path))
      return "Generation";
    return "Answers and research";
  },
});
