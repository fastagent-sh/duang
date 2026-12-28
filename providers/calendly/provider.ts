import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Calendly: a team's Calendly scheduling: event types and their availability, scheduled events and their invitees (list, cancel), availability schedules and busy times, contacts, groups, organization members and invitations, locations, activity log, routing forms, meeting notes and data compliance deletions, through Calendly's API (version 2) with a personal access token that a member makes and pastes. It acts as that member, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Calendly with a credential.
// Calendly answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's owner or plan does not allow (some operations need a paid plan or an owner role), which is not the connection's to mend. A list names its next page in `pagination.next_page_token`, with `page_token` as the query.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const token = at(response.body, "pagination", "next_page_token");
    return typeof token === "string"
      ? { query: { ...input.query, page_token: token } }
      : null;
  },
};

export const calendly: ProviderDefinition = {
  name: "calendly",
  meta: {
    title: "Calendly",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Calendly: event types, scheduled events and invitees, availability, contacts, groups, organization members and the activity log.",
    homepage: "https://calendly.com",
    documentation: "https://developer.calendly.com/api-docs",
    ask: [
      {
        say: "Which meetings do I have scheduled this week?",
        operation: "scheduled-events-list-scheduled-events",
      },
      {
        say: "Cancel the meeting with Ana tomorrow and tell her why.",
        operation: "scheduled-events-create-scheduled-event-cancellation",
      },
      {
        say: "What times are free for the 30-minute intro event next week?",
        operation: "event-types-list-event-type-available-times",
      },
    ],
    limits: [
      "Cancelling an event or deleting an invitee's data notifies people, and cannot be undone.",
      "A scheduled event's record can carry the password of its video meeting, returned as Calendly sends it. It cannot make or read OAuth tokens or webhook signing keys.",
      "It acts as the token's owner; organization-wide reads need an owner or admin role.",
    ],
    keySource: {
      url: "https://calendly.com/integrations/api_webhooks",
      steps: [
        "Open Integrations, then API & Webhooks.",
        "Generate a personal access token and name it.",
        "Copy the token; Calendly shows it once.",
      ],
    },
  },
  hosts: ["https://api.calendly.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(generated, "page_token", PAGES),
};
