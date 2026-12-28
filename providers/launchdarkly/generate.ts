// Writes the operations of providers/launchdarkly from the OpenAPI document that LaunchDarkly
// publishes for its REST API.
//
//   bun providers/launchdarkly/generate.ts && bunx biome check --write providers/launchdarkly
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (access tokens, SDK keys, webhooks' secrets, integrations' settings) is found by
// generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "launchdarkly",
  source: "LaunchDarkly openapi.json",
  url: "https://app.launchdarkly.com/api/v2/openapi.json",
  prefix: "",
  // The projects and the environments carry the SDK keys of the environments, and the keys of the
  // projects are what the flags are reached by, so they are kept and said in `limits`.
  keep: ({ method, path }) =>
    method === "GET" &&
    /^\/api\/v2\/projects(\/\{projectKey\})?(\/environments(\/\{environmentKey\})?)?$/.test(
      path,
    ),
});
