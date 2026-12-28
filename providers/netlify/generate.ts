// Writes the operations of providers/netlify from the Swagger document that Netlify publishes for
// its API (version 2.0, which generate-app.ts reads as OpenAPI 3).
//
//   bun providers/netlify/generate.ts && bunx biome check --write providers/netlify
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (access tokens, a site's environment variables and build hooks, deploy keys) is found
// by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "netlify",
  source: "Netlify swagger",
  url: "https://open-api.netlify.com/swagger.json",
  prefix: "/api/v1",
  // A site's own answer carries its password protection's password; the site is what the provider
  // is for, so it is kept, and said in `limits`.
  keep: ({ path }) =>
    /^\/api\/v1\/(\{account_slug\}\/)?sites(\/\{site_id\})?$/.test(path),
  // A hook's address is what triggers it, and a notification hook carries the secret of what it
  // posts to.
  refuse: ({ method, path }) =>
    method !== "DELETE" &&
    /\/(build_hooks|hooks|agent_runners)(\/|$)|\/hooks\b/.test(path)
      ? "A hook's address and settings hold what triggers it or the secret of what it posts to"
      : undefined,
});
