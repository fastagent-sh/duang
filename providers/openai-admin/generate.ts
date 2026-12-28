// Writes the operations of providers/openai-admin from the OpenAPI document that OpenAI publishes
// for its API, keeping only the administration of an organization: usage and costs, projects, users,
// invites, groups and roles, rate limits, certificates and audit logs. The models and what they are
// asked to do (chat, images, files, fine-tuning) are not what this provider is for.
//
//   bun providers/openai-admin/generate.ts && bunx biome check --write providers/openai-admin
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (the admin API keys, a project's keys, a service account's key) is found by
// generate-app.ts and by the names below.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "openai-admin",
  source: "openai-openapi",
  url: "https://raw.githubusercontent.com/openai/openai-openapi/master/openapi.yaml",
  refuse: ({ path }) => {
    if (!path.startsWith("/organization"))
      return "It is the use of a model, not the administration of the organization";
    if (/\/external_key/.test(path))
      return "It registers the keys of the organization's own key management";
    if (/\/admin_api_keys|\/api_keys/.test(path))
      return "It is about API keys, which are credentials";
    return undefined;
  },
});
