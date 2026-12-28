import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// OpenAI Admin: the administration of a team's OpenAI organization: usage and costs, projects, rate limits and spend limits, users, invites, groups and roles, service accounts (without their keys), certificates and data retention, through OpenAI's organization API with an admin key that an owner makes and pastes. It does not run models: that is for the model's own API. It is the team's own organization, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against OpenAI Admin with a credential.
// OpenAI answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for a key that is not an admin key or lacks the scope, which is not the connection's to mend. A list names its next page in `last_id` when `has_more` is true.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const last = at(response.body, "last_id");
    return at(response.body, "has_more") === true && typeof last === "string"
      ? { query: { ...input.query, after: last } }
      : null;
  },
};

export const openaiAdmin: ProviderDefinition = {
  name: "openai-admin",
  meta: {
    title: "OpenAI Admin",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's OpenAI organization: usage and costs, projects, rate and spend limits, users, invites, groups, roles and service accounts.",
    homepage: "https://platform.openai.com",
    documentation:
      "https://platform.openai.com/docs/api-reference/administration",
    ask: [
      {
        say: "How much did the organization spend on OpenAI this month, by project?",
        operation: "usage-costs",
      },
      {
        say: "Lower the rate limits of the staging project's gpt-4o model.",
        operation: "update-project-rate-limits",
      },
      {
        say: "Invite sam@example.com to the organization as a reader.",
        operation: "invite-user",
      },
    ],
    limits: [
      "It cannot make, list or read API keys of any kind, including admin keys and a service account's key.",
      "It does not call models: chat, images, files, fine-tuning and the like are not reached.",
      "It needs an admin key, which an organization owner makes; an ordinary key is refused with 403.",
    ],
    keySource: {
      url: "https://platform.openai.com/settings/organization/admin-keys",
      steps: [
        "As an organization owner, open Settings, then Admin keys.",
        "Create a new admin key and name it.",
        "Copy the key; OpenAI shows it once.",
      ],
    },
  },
  hosts: ["https://api.openai.com/v1"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(generated, "after", PAGES),
};
