// Writes the operations of providers/paddle from the OpenAPI document that Paddle publishes for
// Paddle Billing.
//
//   bun providers/paddle/generate.ts && bunx biome check --write providers/paddle
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, client-side tokens, notification destinations' secrets) is found by
// generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "paddle",
  examples: {
    "create-transaction": {
      body: { items: [{ price_id: "pri_01example", quantity: 1 }] },
    },
  },
  source: "Paddle openapi",
  url: "https://raw.githubusercontent.com/PaddleHQ/paddle-openapi/main/v1/openapi.yaml",
  ignoreHeaders: ["Paddle-Version"],
});
