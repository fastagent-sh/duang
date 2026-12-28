import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Kit: a creator's Kit (formerly ConvertKit) account: subscribers and their tags, forms, sequences, broadcasts and their stats, custom fields, segments, email templates, purchases and webhooks' records, through Kit's API (version 4) with an API key that the owner makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Kit with a credential.
// Kit answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for what the account's plan or permissions do not allow, which is not the connection's to mend. The names are made from the method and the path: list-subscribers lists, get-subscribers reads one, create-, update- and delete- change.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    if (at(response.body, "pagination", "has_next_page") !== true) return null;
    const after = at(response.body, "pagination", "end_cursor");
    return typeof after === "string"
      ? { query: { ...input.query, after } }
      : null;
  },
};

export const kit: ProviderDefinition = {
  name: "kit",
  meta: {
    title: "Kit",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A creator's Kit account: subscribers, tags, forms, sequences, broadcasts and stats, custom fields, segments, templates and purchases.",
    homepage: "https://kit.com",
    documentation: "https://developers.kit.com/api-reference/overview",
    ask: [
      {
        say: "How many subscribers did we gain this month?",
        operation: "list-account-growth-stats",
      },
      {
        say: "Tag ana@example.com as a customer.",
        operation: "create-bulk-tags-subscribers",
      },
      {
        say: "How did the last broadcast perform?",
        operation: "list-broadcasts-stats",
      },
    ],
    limits: [
      "A broadcast sent reaches real subscribers, and cannot be recalled.",
      "It cannot make or read API keys, OAuth tokens or webhook secrets.",
      "It reaches one account, the one the key belongs to.",
    ],
    keySource: {
      url: "https://app.kit.com/account_settings/developer_settings",
      steps: [
        "Open Settings, then Developer, and create a v4 API key.",
        "Name it for what it is for.",
        "Copy the key; Kit shows it once.",
      ],
    },
  },
  hosts: ["https://api.kit.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "X-Kit-Api-Key", value: "{key}" }],
  },
  failure,
  operations: paged(generated, "after", PAGES),
};
