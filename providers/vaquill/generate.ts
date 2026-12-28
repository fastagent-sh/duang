// Writes the operations of providers/vaquill from the OpenAPI document that Vaquill publishes for
// its developer API.
//
//   bun providers/vaquill/generate.ts && bunx biome check --write providers/vaquill
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. The searches, batches, counts and citation resolvers
// are POST requests that only read. Making, testing, changing and deleting a board watch change
// the account, and a test delivery sends one to the watch's address.
import { generateApp } from "../generate-app";
import { summaries } from "./summaries";

await generateApp({
  provider: "vaquill",
  summaries,
  source: "Vaquill Developer API OpenAPI Spec",
  url: "https://api.vaquill.ai/external/openapi.json",
  read: (name) => !/^(create-watch|test-watch)$/.test(name),
  // `webhookAuth` says how a delivery authenticates to the team's endpoint, and without the
  // secret it goes with, which is taken out, it is a broken configuration.
  credentialFields: ["webhookAuth"],
  // The coverage counts the tokens of a corpus (how long its text is), which is not a credential.
  keep: (found) => found.path === "/api/v1/us/statutes/coverage",
  refuse: (found) =>
    found.tags.includes("Agent Onboarding")
      ? "It signs up for a trial key, or gives one, which is a credential"
      : undefined,
});
