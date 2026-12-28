import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Postmark: a team's Postmark server: sending email (single, batch and with templates), outbound and inbound messages and their details, bounces, delivery, open and click statistics, spam complaints, templates and inbound rules, through Postmark's server API with a server token that a member makes and pastes. A token reaches one server, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Postmark with a credential.
// Postmark answers HTTP 401 for a token it does not know, which the engine reads as a refused credential by default, and 422 with an ErrorCode for a message or a request it will not take (an inactive recipient, an unverified sender), which is a rejection of the call.

export const postmark: ProviderDefinition = {
  name: "postmark",
  meta: {
    title: "Postmark",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's Postmark server: sending email and templates, message details, bounces, delivery, open and click statistics, inbound rules.",
    homepage: "https://postmarkapp.com",
    documentation: "https://postmarkapp.com/developer/api/overview",
    ask: [
      {
        say: "Did the receipt email to ana@example.com bounce?",
        operation: "get-bounces",
      },
      {
        say: "Send the welcome template to ana@example.com.",
        operation: "send-email-with-template",
      },
      {
        say: "What were the open and click counts for the last week?",
        operation: "get-outbound-open-counts",
      },
    ],
    limits: [
      "Sending reaches real recipients, and cannot be recalled.",
      "It cannot read or change the server's configuration, which holds its API tokens, and it does not reach the account API (domains, signatures, servers).",
      "A server token reaches one server, the one it was made for.",
    ],
    keySource: {
      url: "https://account.postmarkapp.com/servers",
      steps: [
        "Open the server, then API Tokens.",
        "Copy the Server API token.",
        "Postmark shows it in the server's settings; a new one can be made there.",
      ],
    },
  },
  hosts: ["https://api.postmarkapp.com"],
  headers: { Accept: "application/json", "Content-Type": "application/json" },
  failure: ({ response }) =>
    response.status === 403 ? "provider_rejected" : undefined,
  auth: {
    inject: [{ in: "header", name: "X-Postmark-Server-Token", value: "{key}" }],
  },
  operations: operationsOf(generated),
};
