import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// ContactOut is a database of professional contact data: from a LinkedIn profile or an email it
// finds a person's work and personal emails and phone numbers, enriches the person and their
// company, verifies emails, searches people and companies, finds the decision makers of a company
// and follows people and companies for changes. It is served only by a team's own connection:
// there is no `usage` yet, so nothing of it is metered or sold. ContactOut takes credits from the
// team's own plan for each result, and `get-stats` says what is left.
//
// The operations are ContactOut's own OpenAPI document (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. Enriching,
// searching and counting are POST requests that only read. A bulk lookup or a bulk verification
// starts a job that spends credits for every row and is read by its `-results` operation, and
// following or unfollowing a company or a person changes the account, so those are writes.
//
// The answers are personal data: emails and phone numbers of people. They are stored as the
// call's response, as any call's is.
//
// Written from the document: nothing here has been checked against ContactOut with a token. A
// token that ContactOut does not know is HTTP 401, which the engine reads as a refused credential
// by default, and 429 is the rate limit. 403 is an endpoint the plan has no access to, or no
// credits left, and is not the connection's to mend, so it is the provider's rejection.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const contactout: ProviderDefinition = {
  name: "contactout",
  meta: {
    title: "ContactOut",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Professional contact data: work and personal emails, phone numbers, profile and company enrichment, and email verification.",
    homepage: "https://contactout.com",
    documentation: "https://api.contactout.com",
    ask: [
      {
        say: "Get the work email and phone number of this LinkedIn profile.",
        operation: "get-contact-info-from-linked-in",
      },
      {
        say: "Is this email address deliverable?",
        operation: "verify-email",
      },
      {
        say: "Who are the decision makers at example.com, with their contact details?",
        operation: "get-decision-makers",
      },
    ],
    limits: [
      "ContactOut takes credits from the team's own plan for each result found, and a plan without access to an endpoint, or out of credits, is refused with 403; `get-stats` says what is left.",
      "The answers are personal data (emails, phone numbers), meant for professional B2B use, so use them as the law and the person's expectations allow.",
      "A bulk lookup or verification runs after the call returns and is read by its `-results` operation, and it spends credits for every row.",
      "Following a person or a company with `track-*` changes the team's account until it is unfollowed with `untrack-*`.",
    ],
    keySource: {
      url: "https://contactout.com/dashboard",
      steps: [
        "Sign in to ContactOut; the API is on a plan that includes it.",
        "Open the API settings of the dashboard and copy the API token.",
      ],
    },
  },
  hosts: ["https://api.contactout.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "token", value: "{key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
