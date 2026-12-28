import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Cal.com: a team's Cal.com scheduling: bookings (list, reschedule, cancel, mark no-show, reassign), event types and their private links, available slots, schedules and availability, connected calendars, teams, organizations and their members, and webhooks' records, through Cal.com's API (version 2) with an API key that a member makes and pastes. It acts as that member, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Cal.com with a credential.
// Cal.com answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for what the member's role does not allow, which is not the connection's to mend. Each group of endpoints is versioned by a `cal-api-version` header, which is an input of the operations that need it and whose value the operation's description gives. The names are those of the document's controllers with the controller and the date left out.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const calcom: ProviderDefinition = {
  name: "calcom",
  meta: {
    title: "Cal.com",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Cal.com: bookings (list, reschedule, cancel), event types, available slots, schedules, calendars, teams and organization members.",
    homepage: "https://cal.com",
    documentation: "https://cal.com/docs/api-reference/v2/introduction",
    ask: [
      {
        say: "Which bookings do I have this week?",
        operation: "bookings-get-bookings",
      },
      {
        say: "Cancel booking abc123 and tell the attendee why.",
        operation: "bookings-cancel-booking",
      },
      {
        say: "Reschedule booking abc123 to Thursday at 10:00.",
        operation: "bookings-reschedule-booking",
      },
    ],
    limits: [
      "Cancelling or rescheduling a booking notifies the attendees, and cannot be undone silently.",
      "It cannot make or read API keys, OAuth clients' secrets or webhooks' secrets, and it does not create bookings or event types where their answers carry a secret.",
      "Each operation takes the cal-api-version header its group is on.",
    ],
    keySource: {
      url: "https://app.cal.com/settings/developer/api-keys",
      steps: [
        "Open Settings, then Developer, then API keys.",
        "Create a key with an expiry.",
        "Copy the key; Cal.com shows it once.",
      ],
    },
  },
  hosts: ["https://api.cal.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
