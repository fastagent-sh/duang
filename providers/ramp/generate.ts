// Writes the operations of providers/ramp from the OpenAPI document that Ramp publishes for its
// Developer API.
//
//   bun providers/ramp/generate.ts && bunx biome check --write providers/ramp
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (card numbers, tokens) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "ramp",
  source: "Ramp developer API",
  url: "https://docs.ramp.com/openapi/developer-api.json",
  refuse: ({ path }) =>
    /vault|card-?number|tokenize/i.test(path)
      ? "It makes or gives a card's number, which is a credential"
      : undefined,
});
