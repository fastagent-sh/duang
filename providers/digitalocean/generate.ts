// Writes the operations of providers/digitalocean from the OpenAPI document that DigitalOcean
// publishes for its API.
//
//   bun providers/digitalocean/generate.ts && bunx biome check --write providers/digitalocean
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (a database's users and connection, a cluster's kubeconfig and credentials, a Spaces
// key) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "digitalocean",
  source: "DigitalOcean public.v2",
  url: "https://api-engineering.nyc3.cdn.digitaloceanspaces.com/spec-ci/DigitalOcean-public.v2.yaml",
  keep: ({ path }) => path.startsWith("/v2/account/keys"), // public keys
  refuse: ({ path }) =>
    /kubeconfig|\/credentials|\/databases\/\{[^}]+\}\/users/.test(path)
      ? "It gives credentials for a cluster or a database"
      : undefined,
});
