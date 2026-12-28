// Writes the operations of providers/discord from the OpenAPI document that Discord publishes for
// its HTTP API.
//
//   bun providers/discord/generate.ts && bunx biome check --write providers/discord
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (webhooks, which are addressed by a token, and the OAuth exchange) is found by
// generate-app.ts and by the names below.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "discord",
  source: "Discord HTTP API (Preview)",
  url: "https://raw.githubusercontent.com/discord/discord-api-spec/main/specs/openapi.json",
  refuse: ({ path }) =>
    /\{webhook_token\}|\/webhooks\/\{webhook_id\}\/\{/.test(path) ||
    /^\/(\/)?oauth2/.test(path)
      ? "A webhook is addressed by its token, which is a credential, and the OAuth exchange makes tokens"
      : undefined,
});
