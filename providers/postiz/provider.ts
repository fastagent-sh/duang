import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Postiz: a team's Postiz social media scheduler (Postiz Cloud): the connected channels and their groups, posts (schedule, publish, delete, change status, settings), post and channel analytics, media (upload from a URL, list, generate video), notifications, free slots, connect links and the AI clipping jobs, through Postiz's public API with an API key that a member makes and pastes. It posts to the team's own social accounts, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Postiz with a credential.
// Postiz answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for what the key may not do, which is not the connection's to mend. The key is sent as the Authorization header, with no scheme. Only Postiz Cloud is here; a self-hosted instance has an address of its own.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const postiz: ProviderDefinition = {
  name: "postiz",
  meta: {
    title: "Postiz",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's Postiz Cloud: connected social channels, scheduled posts and their status, analytics, media, notifications and clipping jobs.",
    homepage: "https://postiz.com",
    documentation: "https://docs.postiz.com/public-api/introduction",
    ask: [
      {
        say: "Schedule this post for tomorrow 9am on LinkedIn and X.",
        operation: "create-post",
      },
      { say: "Which channels are connected?", operation: "list-integrations" },
      { say: "How did last week's posts perform?", operation: "get-analytics" },
    ],
    limits: [
      "A post published or scheduled appears on the team's real social accounts, and a published one stays public until it is deleted there.",
      "It cannot upload a media file as a body, only from a URL.",
      "It reaches Postiz Cloud, not a self-hosted instance.",
    ],
    keySource: {
      url: "https://platform.postiz.com/settings",
      steps: ["Open Settings, then Public API.", "Copy the API key."],
    },
  },
  hosts: ["https://api.postiz.com/public/v1"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "{key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
