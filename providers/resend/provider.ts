import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Resend: a team's email sending and its records: sent emails and their delivery state, domains and their verification, broadcasts, audiences and contacts, automations, events and templates, through Resend's API with an API key that a member makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Resend with a credential.
// Resend answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for a key that may only send, or a domain it may not use, which is not the connection's to mend.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    if (at(response.body, "has_more") !== true) return null;
    const list = at(response.body, "data");
    const last = Array.isArray(list)
      ? at(list[list.length - 1], "id")
      : undefined;
    return typeof last === "string"
      ? { query: { ...input.query, after: last } }
      : null;
  },
};

export const resend: ProviderDefinition = {
  name: "resend",
  meta: {
    title: "Resend",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's Resend: sending email, delivery status, domains and their verification, broadcasts, contacts, automations and templates.",
    homepage: "https://resend.com",
    documentation: "https://resend.com/docs/api-reference",
    ask: [
      {
        say: "Did the welcome email to ana@example.com get delivered?",
        operation: "emails-list",
      },
      {
        say: "Send a broadcast of the April newsletter to the customers segment.",
        operation: "broadcasts-send",
      },
      {
        say: "Is our sending domain verified, and which DNS records are missing?",
        operation: "domains-get",
      },
    ],
    limits: [
      "Sending and broadcasts are real email to real recipients; they cannot be unsent once delivered.",
      "It cannot make, list or read API keys, or read a webhook's signing secret.",
      "A key made for sending only cannot read or change the rest.",
    ],
    keySource: {
      url: "https://resend.com/api-keys",
      steps: [
        "Open API Keys in the Resend dashboard and create a key.",
        "Give it Full access, or Sending access to one domain to limit what the Agent may do.",
        "Copy the key; Resend shows it once.",
      ],
    },
  },
  hosts: ["https://api.resend.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(generated, "after", PAGES),
};
