// Writes the operations of providers/infisical from the OpenAPI document that Infisical publishes
// for its API.
//
//   bun providers/infisical/generate.ts && bunx biome check --write providers/infisical
//
// Infisical is a place for secrets, and what a secret is, a connection's credentials, an auth
// method's client secrets and the tokens are credentials, so only the structure around them is
// written: organizations and roles, projects, their users, groups and identities, environments,
// folders, secret imports, project templates, groups, identities and the audit log.
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

const KEEP = new Set([
  "Organizations",
  "Organization Roles",
  "Sub Organizations",
  "Projects",
  "Project Roles",
  "Project Users",
  "Project Groups",
  "Project Identities",
  "Project Identity Membership",
  "Environments",
  "Folders",
  "Groups",
  "Identities",
  "Organization Identity Membership",
  "Audit Logs",
  "Project Templates",
  "Secret Imports",
  "Identity Specific Privileges",
  "Identity Specific Privileges V2",
  "Secret Validation Rules",
]);

await generateApp({
  provider: "infisical",
  source: "Infisical API openapi",
  url: "https://app.infisical.com/api/docs/json",
  prepareDocument: (document) => {
    document.servers = [{ url: "https://us.infisical.com" }];
  },
  refuse: ({ tags }) =>
    tags[0] !== undefined && KEEP.has(tags[0])
      ? undefined
      : "It is about secrets, connections, keys or the products built on them, which are credentials",
});
