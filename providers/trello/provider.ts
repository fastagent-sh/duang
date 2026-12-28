import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Trello: a team's Trello boards: boards, lists, cards and their comments, checklists, labels, attachments' records, custom fields, members, workspaces (organizations) and search, through Trello's REST API with an API key and a token that a member makes and pastes. It acts as that member, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Trello with a credential.
// Trello takes the key and the token as query parameters of every request. It answers 401 for a pair it does not know, which the engine reads as a refused credential by default, and 403 or 401 with a message for a board the member cannot see, which is not the connection's to mend. The document has no operation ids, so each name is the method and the path, with {id} written as id.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const trello: ProviderDefinition = {
  name: "trello",
  meta: {
    title: "Trello",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Trello: boards, lists, cards and comments, checklists, labels, custom fields, members, workspaces and search.",
    homepage: "https://trello.com",
    documentation: "https://developer.atlassian.com/cloud/trello/rest",
    ask: [
      {
        say: "Which cards are in the Doing list of the Launch board?",
        operation: "get-lists-id-cards",
      },
      { say: "Move card 5f3 to the Done list.", operation: "put-cards-id" },
      {
        say: "Create a card 'Fix signup bug' in the Backlog list.",
        operation: "post-cards",
      },
    ],
    limits: [
      "It cannot read or make tokens, webhooks or the keys of the app, or the email addresses of members and boards.",
      "It cannot upload attachments from a file, which takes a multipart body.",
      "It acts as the member who made the token, on the boards that member can see.",
    ],
    keySource: {
      url: "https://trello.com/power-ups/admin",
      steps: [
        "Open the Power-Up admin page, make a Power-Up (or use the team's), and copy its API key.",
        "From the key's page, follow the link to generate a token, and authorize it with read and write access.",
        "Copy the token; Trello shows it once.",
      ],
    },
  },
  hosts: ["https://api.trello.com/1"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      { name: "apiKey", secret: true, label: "Power-Up API key" },
      { name: "token", secret: true, label: "API token" },
    ],
    inject: [
      { in: "query", name: "key", value: "{apiKey}" },
      { in: "query", name: "token", value: "{token}" },
    ],
  },
  failure,
  operations: operationsOf(generated),
};
