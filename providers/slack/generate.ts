// Writes the operations of providers/slack from the Swagger document that Slack publishes for its
// Web API.
//
//   bun providers/slack/generate.ts && bunx biome check --write providers/slack
//
// Slack's methods take a form, and take the same fields as JSON, which is what is sent: the fields
// of each form are the properties of its body. The `token` that the document lists on every method
// is the credential, which the connection sends as a header, so it is not an input.
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (tokens, app and OAuth methods, webhooks) is found by generate-app.ts and by the names
// below.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "slack",
  source: "Slack Web API swagger (slack_web.json)",
  url: "https://api.slack.com/specs/openapi/v2/slack_web.json",
  prefix: "/api",
  formAsJson: true,
  dropParameters: ["token"],
  // Methods that read are POST like the others; what they are called says so.
  read: (name) =>
    /(^|-)(list|info|history|replies|get|search|members|lookup|permalink|read|counts?)(-|$)/.test(
      name,
    ) &&
    !/(post|create|delete|update|set|add|remove|archive|invite|kick|join|leave|open|close|rename|mark|schedule|unfurl|upload|invalidate|reset|assign|restrict|convert|disconnect)/.test(
      name,
    ),
  refuse: ({ path }) =>
    /^\/api\/(oauth|apps\.(event|manifest)|auth\.(revoke|test)|tooling|admin\.apps\.(config|manifest)|openid)/.test(
      path,
    ) || /^\/api\/(apps\.connections|rtm)/.test(path)
      ? "It is about the app's own credentials, tokens or its connection, not the workspace"
      : undefined,
});
