// Writes the operations of providers/postmark from the Swagger document that Postmark publishes
// for its server API (kept by APIs.guru).
//
//   bun providers/postmark/generate.ts && bunx biome check --write providers/postmark
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "postmark",
  source: "Postmark server API swagger (APIs.guru)",
  url: "https://api.apis.guru/v2/specs/postmarkapp.com/server/1.0.0/swagger.json",
  ignoreHeaders: ["X-Postmark-Server-Token", "Accept", "Content-Type"],
  // The server's configuration carries its API tokens.
  refuse: ({ path }) =>
    path === "/server"
      ? "The server's configuration holds its API tokens"
      : undefined,
  dropParameters: ["X-Postmark-Server-Token"],
});
