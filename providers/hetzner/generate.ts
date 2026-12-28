// Writes the operations of providers/hetzner from the OpenAPI document that Hetzner publishes for
// the Cloud API.
//
//   bun providers/hetzner/generate.ts && bunx biome check --write providers/hetzner
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. Here that includes a server's root password (reset, or
// made when a server is created), the rescue mode's and the console's passwords.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "hetzner",
  source: "Hetzner Cloud API",
  url: "https://docs.hetzner.cloud/cloud.spec.json",
  keep: ({ path }) => path.startsWith("/ssh_keys"), // public keys
  refuse: ({ path }) =>
    /\/(reset_password|enable_rescue|request_console)$/.test(path)
      ? "It gives a password that the server or its console is reached with"
      : undefined,
});
