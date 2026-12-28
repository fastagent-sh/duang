import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Statuspage: a team's Atlassian Statuspage pages: incidents (declare, update, resolve, postmortems, scheduled maintenance and their subscribers), components and component groups, metrics and metric providers, subscribers, templates, page access users and groups and the page's settings, through the Statuspage API (version 1) with an API key that a member makes and pastes. What it posts is read by the team's customers, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Statuspage with a credential.
// Statuspage answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for a page or an action the key may not reach, which is not the connection's to mend. The key is sent in the Authorization header after `OAuth `. Nearly every path begins with the page's id (`/pages/{page_id}`), which the list-pages operation gives, and the names leave it out. A PUT and a PATCH of one record are both here, the PUT named with -put.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const statuspage: ProviderDefinition = {
  name: "statuspage",
  meta: {
    title: "Statuspage",
    topics: ["monitoring"],
    kind: "app",
    logo,
    summary:
      "A team's Statuspage: incidents and their updates, scheduled maintenance, components, metrics, subscribers, templates and page access.",
    homepage: "https://www.atlassian.com/software/statuspage",
    documentation: "https://developer.statuspage.io",
    ask: [
      {
        say: "Declare a major outage on the checkout component and tell subscribers.",
        operation: "create-incidents",
      },
      {
        say: "Mark the incident as resolved with a closing update.",
        operation: "update-incidents",
      },
      {
        say: "Which components are not operational right now?",
        operation: "list-components",
      },
    ],
    limits: [
      "An incident or a maintenance posted is shown on the public page and sent to the subscribers by email, SMS and webhook, and cannot be recalled.",
      "It cannot make or read API keys, or read subscribers' tokens.",
      "Three delete operations of page access are left out because their names clash.",
    ],
    keySource: {
      url: "https://manage.statuspage.io",
      steps: [
        "Sign in to Statuspage, click your avatar menu, and select API info.",
        "Copy an organization API key (account owner required) and note the page ID from your page settings.",
      ],
    },
  },
  hosts: ["https://api.statuspage.io/v1"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "OAuth {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
