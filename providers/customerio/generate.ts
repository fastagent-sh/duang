// Writes the operations of providers/customerio from the OpenAPI document that Customer.io
// publishes for its App API.
//
//   bun providers/customerio/generate.ts && bunx biome check --write providers/customerio
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, the app's keys) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "customerio",
  source: "Customer.io docs openapi",
  url: "https://docs.customer.io/openapi.json",
  prepareDocument: (document) => {
    // The document has two APIs, each operation with the servers of its own: the App API at
    // api.customer.io, which is kept, and the Track API at track.customer.io, which takes the
    // events and the people of the app and is another key.
    document.servers = [{ url: "https://api.customer.io" }];
    const paths = document.paths as Record<string, Record<string, unknown>>;
    for (const [path, item] of Object.entries(paths)) {
      const holders = [
        item,
        ...["get", "post", "put", "patch", "delete"].map(
          (method) => item[method],
        ),
      ];
      for (const holder of holders) {
        const given = (holder as { servers?: { url: string }[] } | undefined)
          ?.servers;
        if (given === undefined) continue;
        if (given.some((server) => server.url === "https://api.customer.io"))
          delete (holder as { servers?: unknown }).servers;
        else delete paths[path];
      }
    }
  },
});
