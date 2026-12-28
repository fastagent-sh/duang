import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Supabase: a team's projects through Supabase's Management API, with an access token that a member
// makes and pastes: the project's database (SQL, migrations, backups, replicas and settings),
// branches, Edge Functions, storage and realtime settings, custom domains, network restrictions,
// Auth's providers and the organization's members. It is the team's own account, so it is served
// only by the team's connection, and is never priced or routed. (This is the Management API; a
// project's own REST, Auth and Storage APIs are reached with the project's keys, which are not
// reached from here.)
//
// The operations are Supabase's own OpenAPI document (see generate.ts), read as a team's import of
// it is: each operation takes the document's parameters under their own names. What it leaves out
// is in generated/skipped.ts with the reason: what takes or gives a credential (a call's request
// and response are stored), and what changes what the account is billed.
//
// Written from the document: nothing here has been checked against Supabase with a token. A token
// Supabase does not know is HTTP 401, which the engine reads as a refused credential by default.
// Supabase answers 403 for what the token's account may not do, which is the account's and not
// the connection's to mend, so it is a rejection and the connection stays in use.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const supabase: ProviderDefinition = {
  name: "supabase",
  meta: {
    title: "Supabase",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Supabase projects: SQL and migrations, backups, branches, Edge Functions, custom domains, network restrictions and Auth settings.",
    homepage: "https://supabase.com",
    documentation: "https://supabase.com/docs/reference/api",
    ask: [
      {
        say: "How many users signed up this week? Query the project's database.",
        operation: "v1-read-only-query",
      },
      {
        say: "Pause the staging project.",
        operation: "v1-pause-a-project",
      },
      {
        say: "What backups does the production database have?",
        operation: "v1-list-all-backups",
      },
    ],
    limits: [
      "It cannot make or read API keys, the database's password, signing keys or the secrets of Auth's configuration, so it cannot create a project (that takes the password).",
      "It cannot set the value of a secret or read a branch's database credentials.",
      "It does not change what a project is billed.",
      "It reaches only the organizations and projects the team's access token can see.",
    ],
    keySource: {
      url: "https://supabase.com/dashboard/account/tokens",
      steps: [
        "Open Access Tokens in your account preferences and generate a new token.",
        "Name it for what it is for.",
        "Copy the token; Supabase shows it once. It reaches every organization its owner is in.",
      ],
    },
  },
  hosts: ["https://api.supabase.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
