// Writes the operations of providers/search1api from the OpenAPI document that Search1API
// publishes for its API.
//
//   bun providers/search1api/generate.ts && bunx biome check --write providers/search1api
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. Every search, crawl, extraction, map and screenshot is a
// POST request that only reads. A deep crawl starts a paid task that is read later, and a report
// of a problem is sent to Search1API, so those are writes.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "search1api",
  source: "Search1API OpenAPI Spec",
  url: "https://api.search1api.com/openapi.json",
  read: (name) => name !== "feedback" && name !== "deepcrawl",
  refuse: (found) =>
    found.path === "/health"
      ? "It is the service's health check, not data"
      : undefined,
});
