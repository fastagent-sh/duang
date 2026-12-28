import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Reverse Contact is a database of professional profiles and companies: it enriches a person or a
// company from a social profile address, a name and a company, or an email; searches the profiles
// and companies by attributes, by a sentence or by likeness to one; finds a person's work email and
// phone; and keeps lists of people and bulk enrichments. It is served only by a team's own
// connection: there is no `usage` yet, so nothing of it is metered or sold. Reverse Contact takes
// credits from the team's own account for each result.
//
// The operations are Reverse Contact's own OpenAPI document (see generate.ts), read as a team's
// import of it is: each operation takes the document's parameters under their own names. The
// enrichments, searches, profile fetches and contact lookups only read, though they are POST
// requests. A lookup that has to be sourced live answers with a webhook id, and `poll-webhook`
// reads where it is. Making a list, adding to it, importing into it and a bulk enrichment are
// writes.
//
// The answers are personal data: a name, a work history, an email, a phone number. They are stored
// as the call's response, as any call's is.
//
// Written from the document: nothing here has been checked against Reverse Contact with a key. A
// key that Reverse Contact does not know or that has expired is HTTP 401, which the engine reads as
// a refused credential by default, and 429 is the rate limit. 402 is an account with no credits,
// which is not the connection's to mend, so it is the provider's rejection.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 ? "provider_rejected" : undefined;

export const reverseContact: ProviderDefinition = {
  name: "reverse-contact",
  meta: {
    title: "Reverse Contact",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "People and company data: enrich a profile, search by attributes or a sentence, and find work emails and phone numbers.",
    homepage: "https://www.reversecontact.com",
    documentation: "https://docs.reversecontact.com",
    ask: [
      {
        say: "Enrich this LinkedIn profile with the person's current role, company and work history.",
        operation: "enrich-person",
      },
      {
        say: "Find the work email of the head of sales at example.com.",
        operation: "find-contact-email",
      },
      {
        say: "Find VPs of Engineering at Series B fintech companies in Germany.",
        operation: "search-people-by-prompt",
      },
    ],
    limits: [
      "Reverse Contact takes credits from the team's own account: 2 for an enriched profile, 1 for each search result, 3 to 8 for an email and 20 for a phone number; a lookup that finds nothing is free.",
      "The answers are personal data (names, roles, emails, phone numbers), so use them as the law and the person's expectations allow.",
      "A live lookup answers with a webhook id when it is sourced after the request, and `poll-webhook` reads the result.",
      "It changes the team's lists and starts bulk enrichments, which spend credits for every person.",
    ],
    keySource: {
      url: "https://app.reversecontact.com",
      steps: [
        "Sign in to Reverse Contact and open the developer dashboard.",
        "Create an API key; it begins with rc_.",
      ],
    },
  },
  hosts: ["https://api.reversecontact.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
