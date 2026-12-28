// Writes the operations of providers/pulumi from the OpenAPI document that Pulumi publishes for the
// Pulumi Cloud API.
//
//   bun providers/pulumi/generate.ts && bunx biome check --write providers/pulumi
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (access tokens, a stack's secrets and configuration values, ESC environments' values,
// deployment settings that carry them) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "pulumi",
  source: "Pulumi Cloud pulumi-spec",
  url: "https://api.pulumi.com/api/openapi/pulumi-spec.json",
  refuse: ({ path }) =>
    /\/(decrypt|encrypt|open|environments\/.*\/(open|decrypt))|\/(config|secrets)\b/.test(
      path,
    )
      ? "It reads or sets configuration, which holds secrets, or opens an environment's values"
      : undefined,
});
