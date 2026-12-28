// Writes the operations of providers/linode from the OpenAPI document that Akamai publishes for
// the Linode API (version 4).
//
//   bun providers/linode/generate.ts && bunx biome check --write providers/linode
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (root passwords, personal access tokens, API tokens, OAuth clients' secrets, object
// storage keys, database credentials) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "linode",
  source: "Linode API openapi.json",
  url: "https://raw.githubusercontent.com/linode/linode-api-docs/development/openapi.json",
  prefix: "",
  dropParameters: ["apiVersion"],
  examples: {
    "post-linode-instance": {
      body: { type: "g6-nanode-1", region: "us-east", label: "example" },
    },
  },
  prepareDocument: (document) => {
    // The version is a parameter in the path of every operation; the provider sends v4.
    document.paths = Object.fromEntries(
      Object.entries(document.paths as Record<string, unknown>).map(
        ([path, item]) => [path.replace("/{apiVersion}", "/v4"), item],
      ),
    );
  },
  group: ({ tags, path }) =>
    (tags[0] ?? path.split("/")[2] ?? "Other")
      .replace(/&/g, "and")
      .slice(0, 40),
});
