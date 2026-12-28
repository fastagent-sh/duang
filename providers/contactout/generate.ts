// Writes the operations of providers/contactout from the OpenAPI document that ContactOut
// publishes for its API.
//
//   bun providers/contactout/generate.ts && bunx biome check --write providers/contactout
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. ContactOut's document is not valid YAML as published: a
// few messages in its examples hold a colon and a space (`You're out of credits: https://...`)
// without being quoted, so the parts of such a line after its key are quoted here before the
// document is read.
import { parse } from "yaml";
import { generateApp } from "../generate-app";

const URL = "https://api.contactout.com/openapi.yaml";

const response = await fetch(URL);
if (!response.ok) throw new Error(`${URL}: ${response.status}`);
const text = (await response.text()).replace(
  /^(\s*(?:- )?[A-Za-z_][\w-]*): (?![\s'"|>[{&*!#])([^\n]*: [^\n]*)$/gm,
  (_, key: string, value: string) => `${key}: ${JSON.stringify(value)}`,
);
const document = parse(text, { maxAliasCount: -1 }) as Record<string, unknown>;

await generateApp({
  provider: "contactout",
  source: "ContactOut OpenAPI Spec",
  document,
  // The hashed-email lookup takes at least five profiles.
  examples: {
    "people-identifiers": {
      body: {
        profiles: [1, 2, 3, 4, 5].map(
          (at) => `https://linkedin.com/in/example-person-${at}`,
        ),
      },
    },
  },
  // Enriching, searching and counting are POST requests that only read. A bulk job, and following
  // or unfollowing companies and people, change the account or start paid work.
  read: [
    "enrich-domains",
    "search-companies",
    "enrich-people",
    "search-people",
    "count-people",
    "people-identifiers",
  ],
});
