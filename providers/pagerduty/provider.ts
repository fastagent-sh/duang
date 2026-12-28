import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// PagerDuty: a team's incidents, services, on-call schedules, escalation policies, users and teams, event orchestrations, status pages, maintenance windows and incident workflows, through PagerDuty's REST API with an API key that an admin makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against PagerDuty with a credential.
// PagerDuty answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for what the key may not do, which is the key's and not the connection's to mend.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    if (at(response.body, "more") !== true) return null;
    const offset = at(response.body, "offset");
    const limit = at(response.body, "limit");
    return typeof offset === "number" && typeof limit === "number"
      ? { query: { ...input.query, offset: offset + limit } }
      : null;
  },
};

export const pagerduty: ProviderDefinition = {
  name: "pagerduty",
  meta: {
    title: "PagerDuty",
    topics: ["monitoring"],
    kind: "app",
    logo,
    summary:
      "A team's PagerDuty: incidents, services, on-call schedules, escalation policies, teams, orchestrations, status pages, maintenance windows.",
    homepage: "https://www.pagerduty.com",
    documentation: "https://developer.pagerduty.com/api-reference",
    ask: [
      {
        say: "Which incidents are triggered or acknowledged right now, and who is on call?",
        operation: "list-incidents",
      },
      {
        say: "Acknowledge incident P123ABC and add a note that we are looking into it.",
        operation: "update-incident",
      },
      {
        say: "Put the checkout service in maintenance for the next two hours.",
        operation: "create-maintenance-window",
      },
    ],
    limits: [
      "Writes that name the acting user (such as resolving or merging an incident) take that user's email in the From field; PagerDuty rejects them without one.",
      "It cannot make or read API keys, integration keys or webhook secrets, so services are made without an integration.",
      "It reaches only the account the team's API key belongs to; a read-only key cannot write.",
    ],
    keySource: {
      url: "https://support.pagerduty.com/main/docs/api-access-keys",
      steps: [
        "In PagerDuty, open Integrations, then API Access Keys.",
        "Create a new API key, as read-only if the Agent should not change anything.",
        "Copy the key; PagerDuty shows it once.",
      ],
    },
  },
  hosts: ["https://api.pagerduty.com"],
  headers: {
    Accept: "application/vnd.pagerduty+json;version=2",
    "Content-Type": "application/json",
  },
  auth: {
    inject: [
      { in: "header", name: "Authorization", value: "Token token={key}" },
    ],
  },
  failure,
  operations: paged(generated, "offset", PAGES),
};
