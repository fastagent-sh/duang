// Writes the operations of providers/google-tag-manager from the discovery document that Google
// publishes for the Tag Manager API (version 2), which generate-app.ts reads as an OpenAPI
// document.
//
//   bun providers/google-tag-manager/generate.ts && bunx biome check --write providers/google-tag-manager
//
// The connection asks only to read (`tagmanager.readonly`), so what is kept is the reads of
// accounts, containers and what a container holds. What changes a container, publishes a version
// or manages who may use an account is left out. What is left out is written in generated/skipped.ts
// with the reason; what takes or gives a credential is found by generate-app.ts.
import { fetchSpec, generateApp } from "../generate-app";

const TAG_MANAGER =
  "https://tagmanager.googleapis.com/$discovery/rest?version=v2";

await generateApp({
  provider: "google-tag-manager",
  examples: {},
  source: "Google Tag Manager API v2 discovery document",
  document: await fetchSpec(TAG_MANAGER),
  shareDefs: true,
  refuse: ({ method, name }) => {
    if (method !== "GET")
      return "The connection only reads: it does not ask for the scope that changes a container";
    if (name.includes("user-permissions"))
      return "It reads who may use an account, which needs the scope for managing users, and the connection does not ask for it";
    return undefined;
  },
  // `accounts.containers.workspaces.tags.list` is `containers.workspaces.tags.list`: every
  // container is an account's, so the word says nothing.
  rename: ({ name }) => name.replace(/^accounts\.(?=containers)/, ""),
  group: ({ name }) => name.split(".").at(-2) ?? "other",
});
