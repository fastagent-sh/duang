// Writes the operations of providers/reverse-contact from the OpenAPI document that Reverse Contact
// publishes for its API (version 2).
//
//   bun providers/reverse-contact/generate.ts && bunx biome check --write providers/reverse-contact
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. Reverse Contact files each operation under a tag, which
// is the group here. The enrichments, searches, counts, profile fetches and contact lookups are POST
// requests that only read. Making a list, adding to it and importing into it, a bulk enrichment, and
// cancelling a list's operation or a task change the account or start paid work, so they are writes.
import { generateApp } from "../generate-app";
import { summaries } from "./summaries";

const WRITES = new Set([
  "create-list",
  "add-list-members",
  "import-list-signals",
  "cancel-list-operation",
  "bulk-enrich-persons",
  "cancel-task",
]);

await generateApp({
  provider: "reverse-contact",
  summaries,
  source: "Reverse Contact API OpenAPI Spec",
  url: "https://docs.reversecontact.com/openapi.json",
  // These take one of several ways to name a person or a company, which the document says as a
  // choice and the examples cannot be made from.
  examples: {
    "search-people-lookalike": {
      body: { url: "https://www.linkedin.com/in/jane-doe-example" },
    },
    "live-person": {
      body: { url: "https://www.linkedin.com/in/jane-doe-example" },
    },
    "live-company": {
      body: { url: "https://www.linkedin.com/company/microsoft" },
    },
    "find-contact-email": {
      body: { url: "https://www.linkedin.com/in/jane-doe-example" },
    },
    "find-contact-phone": {
      body: { url: "https://www.linkedin.com/in/jane-doe-example" },
    },
  },
  read: (name) => !WRITES.has(name),
});
