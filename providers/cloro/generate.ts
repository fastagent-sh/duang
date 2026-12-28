// Writes the operations of providers/cloro from the OpenAPI document that cloro publishes for its
// API.
//
//   bun providers/cloro/generate.ts && bunx biome check --write providers/cloro
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. Asking an engine a prompt, resolving a link and reading
// a product are POST requests that only read. Submitting tasks to the queue and clearing it change
// the account.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "cloro",
  source: "cloro OpenAPI Spec",
  url: "https://cloro.dev/openapi.json",
  // ChatGPT's answer carries a `token` to resume the conversation it started, which is a handle on
  // that conversation and does not open the team's account.
  keep: (found) => found.path === "/v1/monitor/chatgpt",
  examples: {
    "monitor-google": {
      body: { query: "best project management software", country: "US" },
    },
    "monitor-google-news": { body: { query: "openai", country: "US" } },
    "monitor-ai-mode": {
      body: { prompt: "best project management software", country: "US" },
    },
  },
  read: (name) =>
    name.startsWith("monitor-") ||
    name === "get-google-product" ||
    name === "resolve-google-goto",
  group: (found) =>
    found.path.startsWith("/v1/monitor/")
      ? "Monitor"
      : found.path.startsWith("/v1/async/")
        ? "Async tasks"
        : "Account and reference",
});
