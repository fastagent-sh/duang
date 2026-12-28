import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Front: a team's Front shared inbox: conversations and their messages and comments, drafts, replies and new messages, inboxes, channels, contacts and accounts, tags, teammates and teams, rules, links, shifts and analytics, through Front's Core API with an API token that an admin makes and pastes. It is the team's own company, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Front with a credential.
// Front answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for a token without the scope or a resource the teammate cannot see, which is not the connection's to mend.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const front: ProviderDefinition = {
  name: "front",
  meta: {
    title: "Front",
    topics: ["support"],
    kind: "app",
    logo,
    summary:
      "A team's Front: conversations and messages, replies and drafts, inboxes, channels, contacts, accounts, tags, teammates and analytics.",
    homepage: "https://front.com",
    documentation: "https://dev.frontapp.com/reference/introduction",
    ask: [
      {
        say: "Which open conversations in the Support inbox have waited more than a day?",
        operation: "list-conversations",
      },
      {
        say: "Reply to conversation cnv_123 saying the fix shipped.",
        operation: "create-message-reply",
      },
      {
        say: "Tag conversation cnv_123 as billing.",
        operation: "add-conversation-tag",
      },
    ],
    limits: [
      "A reply or a message reaches real customers, and cannot be recalled once sent.",
      "It cannot make or read API tokens, the credentials of a channel, or a rule's webhook secret.",
      "It reaches only the company's inboxes, scoped to what the token was given.",
    ],
    keySource: {
      url: "https://app.frontapp.com/settings/developers",
      steps: [
        "Open Settings, then Developers, then API tokens.",
        "Create a token with only the scopes the Agent needs.",
        "Copy the token; Front shows it once.",
      ],
    },
  },
  hosts: ["https://api2.frontapp.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
