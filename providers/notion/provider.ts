import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf } from "../input";
import { type Generated, operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Notion: a team's pages, databases and their data sources, blocks, comments, views, files,
// meeting notes and agents, through Notion's API with an internal connection's token that a member
// makes and pastes. A connection reaches only the pages and databases that were shared with it in
// Notion. It is the team's own account, so it is served only by the team's connection, and is
// never priced or routed.
//
// The operations are Notion's own OpenAPI document (see generate.ts), read as a team's import of
// it is: each operation takes the document's parameters under their own names, and the version
// header is the provider's. What it leaves out is in generated/skipped.ts with the reason: the
// OAuth token exchange, which makes and revokes tokens, and what is not sent as JSON (a file's
// contents, a skill's archive).
//
// Written from the document: nothing here has been checked against Notion with a token. A token
// Notion does not know is HTTP 401 `unauthorized`, which the engine reads as a refused credential
// by default. A connection reaches what was shared with it, and Notion answers 403
// `restricted_resource` for what it may not do, and 404 `object_not_found` for a page it cannot
// see. Those are the connection's access in Notion, not the credential's, so 403 is a rejection
// and the connection stays in use.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

/**
 * A list is followed by the page after `next_cursor` while `has_more` says there is one: the
 * cursor is the next request's `start_cursor`, in its query or in its body, where the list takes
 * it.
 */
function pages(inBody: boolean): PaginationDefinition {
  return {
    next: ({ input, response }) => {
      const cursor = at(response.body, "next_cursor");
      if (at(response.body, "has_more") !== true || typeof cursor !== "string")
        return null;
      return inBody
        ? { body: { ...bodyOf(input), start_cursor: cursor } }
        : { query: { ...input.query, start_cursor: cursor } };
    },
  };
}

/** A list that takes `start_cursor` is given the paging; nothing else is. */
function paged() {
  return operationsOf(generated).map((operation, index) => {
    const one = generated[index] as Generated;
    if (one.fields.start_cursor === "query")
      return { ...operation, pagination: pages(false) };
    const body = one.input.properties?.body as
      | { properties?: Record<string, unknown> }
      | undefined;
    return body?.properties?.start_cursor === undefined
      ? operation
      : { ...operation, pagination: pages(true) };
  });
}

export const notion: ProviderDefinition = {
  name: "notion",
  meta: {
    title: "Notion",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Notion workspace: pages, databases and data sources, blocks, comments, views, files, meeting notes and agents.",
    homepage: "https://www.notion.com",
    documentation: "https://developers.notion.com",
    ask: [
      {
        say: "Which tasks in our roadmap database are due this week?",
        operation: "query-data-source",
      },
      {
        say: "Add a page for today's standup notes under Meetings.",
        operation: "create-page",
      },
      {
        say: "Find the page about our onboarding process.",
        operation: "search",
      },
    ],
    limits: [
      "It cannot make, refresh or revoke a connection's token.",
      "It cannot upload a file's contents or a skill's archive, which Notion takes as multipart.",
      "It reaches only the pages and databases that were shared with the team's connection in Notion, and acts with the capabilities the connection was given.",
    ],
    keySource: {
      url: "https://www.notion.so/profile/integrations",
      steps: [
        "Open Connections in your Notion settings and create an internal connection for the workspace.",
        "Choose its capabilities: read, update and insert content, and comments if they are needed.",
        "Copy the token (the internal integration secret), then share each page or database the work needs with the connection from Notion's menu.",
      ],
    },
  },
  hosts: ["https://api.notion.com"],
  headers: { Accept: "application/json", "Notion-Version": "2026-03-11" },
  auth: {
    oauth: {
      app: "notion",
      authorizeUrl: "https://api.notion.com/v1/oauth/authorize",
      tokenUrl: "https://api.notion.com/v1/oauth/token",
      // Notion configures integration capabilities in the developer portal rather than via `scope`.
      scopes: [],
      authorizeParams: { owner: "user" },
      pkce: false,
      clientAuth: "basic",
      tokenFormat: "json",
      allowApiKey: true,
      account: {
        url: "https://api.notion.com/v1/users/me",
        headers: { "Notion-Version": "2026-03-11" },
        subject: (account) =>
          at(account, "bot", "workspace_id") ?? at(account, "id"),
        label: (account) =>
          at(account, "bot", "workspace_name") ?? at(account, "name"),
        avatar: (account) => at(account, "avatar_url"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(),
};
