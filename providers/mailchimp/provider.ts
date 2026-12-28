import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Mailchimp: a team's Mailchimp audiences and their members, campaigns and their reports, templates, automations, segments, tags, landing pages and e-commerce stores, through Mailchimp's Marketing API with an API key that a member makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Mailchimp with a credential.
// A Mailchimp account lives on one data center, named by the suffix of its API key (`-us21`),
// and a key reaches only its own. A team's connection supplies `dc` (`us1`..`us22`) alongside its
// API key so every operation routes to `https://{dc}.api.mailchimp.com/3.0/...` via `in: "host"`
// instead of hitting `us1` and tripping a 401 credential refusal. Mailchimp answers 401 for a key
// it does not know, which the engine reads as a refused credential by default, and 403 for what
// the account may not do, which is not the connection's to mend. A list is paged by `offset` and
// `count`, over `total_items`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const total = at(response.body, "total_items");
    const offset =
      typeof input.query.offset === "number" ? input.query.offset : 0;
    const count =
      typeof input.query.count === "number" ? input.query.count : 10;
    return typeof total === "number" && offset + count < total
      ? { query: { ...input.query, offset: offset + count } }
      : null;
  },
};

export const mailchimp: ProviderDefinition = {
  name: "mailchimp",
  meta: {
    title: "Mailchimp",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's Mailchimp: audiences and members, campaigns and reports, templates, automations, segments, tags and landing pages.",
    homepage: "https://mailchimp.com",
    documentation: "https://mailchimp.com/developer/marketing/api",
    ask: [
      {
        say: "Which campaigns did we send this month, and how did they open?",
        operation: "get-campaigns",
      },
      {
        say: "Send campaign 4a1c now.",
        operation: "post-campaigns-id-actions-send",
      },
      {
        say: "How many people are subscribed to the newsletter audience?",
        operation: "get-lists",
      },
    ],
    limits: [
      "Sending a campaign reaches the whole audience and cannot be recalled.",
      "Select the data center matching the suffix of your API key (for example `us21` for a key ending in `-us21`).",
      "It cannot make or read API keys, OAuth tokens or a webhook's secret.",
    ],
    keySource: {
      url: "https://admin.mailchimp.com/account/api",
      steps: [
        "Open Account & billing > Extras > API keys and click Create A Key.",
        "Copy the API key; Mailchimp shows it once. Its suffix (such as -us21) is your data center.",
        "Select that data center in the Data center field and save both here.",
      ],
    },
  },
  hosts: ["https://api.mailchimp.com"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "dc",
        label: "Data center",
        options: Array.from({ length: 22 }, (_, index) => {
          const dc = `us${index + 1}`;
          return { value: dc, label: `${dc} (${dc}.api.mailchimp.com)` };
        }),
      },
      {
        name: "key",
        label: "API key",
        placeholder: "xxxxxxxx-us21",
      },
    ],
    inject: [
      { in: "host", value: "{dc}" },
      { in: "basic", username: "duang", password: "{key}" },
    ],
  },
  failure,
  operations: paged(generated, "offset", PAGES),
};
