import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Upstash: a team's Upstash account: Redis databases (plan, regions, eviction, auto-upgrade, daily backups, restore, stats and traffic, move to a team), Vector and Search indexes (rename, plan, transfer, stats), QStash (plan, budget, production pack, stats, IPs) and teams and their members, through Upstash's Developer API with the account's email and an API key that the owner makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Upstash with a credential.
// Upstash answers 401 for an email and a key it does not know, which the engine reads as a refused credential by default, and 403 for what the account may not do, which is not the connection's to mend. The two are sent as HTTP Basic. A database's record carries its password and REST token, so the operations that list, read or create a database are left out, and the ones that change one by its id are kept.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const upstash: ProviderDefinition = {
  name: "upstash",
  meta: {
    title: "Upstash",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Upstash: Redis databases, Vector and Search indexes, QStash plans and budget, backups, usage stats and teams.",
    homepage: "https://upstash.com",
    documentation: "https://upstash.com/docs/devops/developer-api/introduction",
    ask: [
      {
        say: "Move the cache database to the platform team.",
        operation: "move-to-team",
      },
      { say: "Back up the cache database now.", operation: "create-backup" },
      {
        say: "How much traffic did the cache database take this month?",
        operation: "get-database-traffic",
      },
    ],
    limits: [
      "Deleting a database or an index destroys its data, and cannot be undone.",
      "It cannot list, read or create a database, because its record carries the password and REST token; a database is addressed by its id.",
      "It cannot make or read API keys, QStash tokens or signing keys.",
    ],
    keySource: {
      url: "https://console.upstash.com/account/api",
      steps: [
        "Open the console's Account, then Management API.",
        "Create an API key.",
        "Copy the account's email and the key; Upstash shows the key once.",
      ],
    },
  },
  hosts: ["https://api.upstash.com/v2"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "email",
        secret: false,
        label: "Account email",
        placeholder: "you@example.com",
      },
      { name: "apiKey", secret: true, label: "Management API key" },
    ],
    inject: [{ in: "basic", username: "{email}", password: "{apiKey}" }],
  },
  failure,
  operations: operationsOf(generated),
};
