// Writes the operations of providers/google-docs from the discovery document that Google publishes
// for the Google Docs API (version 1), which generate-app.ts reads as an OpenAPI document.
//
//   bun providers/google-docs/generate.ts && bunx biome check --write providers/google-docs
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { fetchSpec, generateApp } from "../generate-app";

const DOCS = "https://docs.googleapis.com/$discovery/rest?version=v1";

/** What Google's descriptions leave unsaid of a change, by the name the document gives. */
const SAID: Readonly<Record<string, string>> = {
  "documents.create":
    "Creates a blank document, in the connected account's Google Drive, with the `title` given, and gives its `documentId`. Text is added with `documents.batch-update`: the body of this call is not used for content.",
  "documents.batchUpdate":
    "Applies one or more updates to a document at once, each a request in `requests`: inserting, replacing or deleting text, formatting, tables, images, named ranges and the like. They are applied together or not at all. Positions are `index`es in UTF-16 code units, which `documents.get` gives for each element; text is best inserted from the end of the document backwards, so earlier positions do not move.",
};

await generateApp({
  provider: "google-docs",
  examples: {
    "documents.get": { documentId: "DOCUMENT_ID" },
    "documents.create": { body: { title: "Meeting notes" } },
    "documents.batch-update": {
      documentId: "DOCUMENT_ID",
      body: {
        requests: [
          { insertText: { location: { index: 1 }, text: "Hello, world\n" } },
        ],
      },
    },
  },
  prepare: (operation) => {
    const said = SAID[String(operation.operationId ?? "")];
    if (said === undefined) return;
    operation.description = said;
    operation.summary = said.split(/(?<=\.)\s/)[0] ?? said;
  },
  source: "Google Docs API v1 discovery document",
  document: await fetchSpec(DOCS),
  shareDefs: true,
  group: () => "documents",
});
