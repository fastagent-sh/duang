import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// incident.io: a team's incident.io account: incidents (declare, update, edit, timeline and activity), follow-ups and actions, alerts, alert sources, routes and attributes, escalations and escalation paths, on-call schedules and overrides, status page incidents, catalog types and entries, custom fields, roles and severities, workflows, users and announcement rules, through incident.io's API with an API key that an admin makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against incident.io with a credential.
// incident.io answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for a permission the key was not given, which is not the connection's to mend. What the provider says is on its way out is left out, and the names are made from the version, so incidents-v2-list lists the incidents of version 2.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const incidentio: ProviderDefinition = {
  name: "incidentio",
  meta: {
    title: "incident.io",
    topics: ["monitoring"],
    kind: "app",
    logo,
    summary:
      "A team's incident.io: incidents and updates, follow-ups, alerts and routes, escalations, on-call schedules, status pages and catalog.",
    homepage: "https://incident.io",
    documentation: "https://api-docs.incident.io",
    ask: [
      {
        say: "Declare a sev2 incident: checkout is returning errors for some users.",
        operation: "incidents-v2-create",
      },
      {
        say: "Which incidents are open right now?",
        operation: "incidents-v2-list",
      },
      {
        say: "Page the payments team's on-call.",
        operation: "escalations-v2-create",
      },
    ],
    limits: [
      "Declaring an incident or an escalation pages real people, and posting an update or a status page change reaches the team and its customers.",
      "It cannot make or read API keys, or webhook and alert source secrets.",
      "What the provider marks as deprecated is not here.",
    ],
    keySource: {
      url: "https://app.incident.io/~/settings/api-keys",
      steps: [
        "Open Settings, then API keys.",
        "Create a key and choose only the permissions the team needs.",
        "Copy the key; incident.io shows it once.",
      ],
    },
  },
  hosts: ["https://api.incident.io"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
