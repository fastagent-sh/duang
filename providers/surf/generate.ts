// Writes the operations of providers/surf from the OpenAPI document that AskSurf publishes for its
// public API.
//
//   bun providers/surf/generate.ts && bunx biome check --write providers/surf
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. Surf files each operation under a tag, which is the
// group here. The document lists two more kinds of key (an admin's and an internal one), and no
// operation of it takes them. The structured query, the SQL query and its preflight are POST
// requests that only read; starting a SQL job runs a paid query and cancelling one stops it, so
// those are writes.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "surf",
  source: "AskSurf Public REST API OpenAPI Spec",
  url: "https://agents.asksurf.ai/openapi.json",
  // Surf is about crypto: a token is a coin, as in `/token/holders` and a trader's `token`, and
  // none of the answers or requests holds a key, so what looks like a credential by name is kept.
  keep: () => true,
  read: ["onchain-structured-query", "onchain-sql", "onchain-sql-preflight"],
});
