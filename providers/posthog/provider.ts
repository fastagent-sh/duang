import {
  at,
  type InputOut,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { type Generated, operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// PostHog: a team's product analytics, feature flags, experiments, surveys, session replay and
// error tracking, through PostHog's API with a personal API key that a member makes and pastes
// (the key carries the scopes it was made for). It is the team's own account, so it is served only
// by the team's connection, and is never priced or routed.
//
// The operations are PostHog's own OpenAPI document (see generate.ts), read as a team's import of
// it is: each operation takes the document's parameters under their own names. What it leaves out
// is in generated/skipped.ts with the reason: what takes or gives a credential (a call's request
// and response are stored), what is not about a team's product data, and what is not sent as JSON.
//
// PostHog Cloud has two regions (`us` and `eu`) with separate API hosts (`us.posthog.com` and
// `eu.posthog.com`). A team's connection supplies `region` (`us` or `eu`) alongside its Personal
// API key so every operation routes to the team's own region automatically via `in: "host"`
// instead of hitting US first and tripping a 401 credential refusal on EU accounts. A self-hosted
// PostHog is not reached.
//
// Written from the document: nothing here has been checked against PostHog with a key. A key that
// PostHog does not know is HTTP 401 `authentication_failed`, which the engine reads as a refused
// credential by default. A key is made for some scopes and projects, and PostHog answers 403 for
// what it does not reach. That is the key's to widen and not the connection's to mend, so it is a
// rejection and the connection stays in use.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

/**
 * A list is followed by the address in `next`: the query of that address is the next page's,
 * whole (an offset, or a cursor). `limit` and `offset` are integers in the document and are in
 * the address as text, so a value is made a number where the operation's input says it is one.
 */
function pages(integers: ReadonlySet<string>): PaginationDefinition {
  return {
    next: ({ input, response }) => {
      const next = at(response.body, "next");
      if (typeof next !== "string" || next === "") return null;
      const query: Record<string, string | number> = {};
      for (const [name, value] of new URL(next).searchParams)
        query[name] = integers.has(name) ? Number(value) : value;
      return { query: { ...input.query, ...query } } satisfies InputOut;
    },
  };
}

/** A list that takes `limit`, `offset` or `cursor` is given the paging; nothing else is. */
function paged(): OperationDefinition[] {
  return operationsOf(generated).map((operation, index) => {
    const one = generated[index] as Generated;
    // PostHog's OpenAPI marks `/api/users/{uuid}/` as `format: "uuid"` even though its own
    // documentation instructs callers to pass `@me` for the authenticated user.
    const adjusted =
      operation.name === "users-retrieve"
        ? {
            ...operation,
            input: {
              type: "object" as const,
              required: ["path"],
              properties: {
                path: {
                  type: "object" as const,
                  required: ["uuid"],
                  properties: {
                    uuid: { type: "string" as const, minLength: 1 },
                  },
                  additionalProperties: false,
                },
              },
              additionalProperties: false,
            },
            examples: [{ input: { path: { uuid: "@me" } } }],
          }
        : operation;
    const properties = (one.input.properties ?? {}) as Record<
      string,
      { type?: string }
    >;
    const takes = ["limit", "offset", "cursor"].some(
      (name) => properties[name] !== undefined && one.fields[name] === "query",
    );
    if (one.method !== "GET" || !takes) return adjusted;
    const integers = new Set(
      Object.entries(properties)
        .filter(
          ([name, schema]) =>
            one.fields[name] === "query" && schema.type === "integer",
        )
        .map(([name]) => name),
    );
    return { ...adjusted, pagination: pages(integers) };
  });
}

export const posthog: ProviderDefinition = {
  name: "posthog",
  meta: {
    title: "PostHog",
    topics: ["analytics"],
    kind: "app",
    logo,
    summary:
      "A team's PostHog project: insights, SQL over events, persons, feature flags, experiments, surveys, session replay and error tracking.",
    homepage: "https://posthog.com",
    documentation: "https://posthog.com/docs/api",
    ask: [
      {
        say: "What were our ten most frequent events over the last week?",
        operation: "query-create",
      },
      {
        say: "Turn off the new-checkout feature flag.",
        operation: "feature-flags-partial-update",
      },
      {
        say: "Which error tracking issues are active, with the most occurrences?",
        operation: "error-tracking-issues-list",
      },
    ],
    limits: [
      "It cannot make or read API keys, make a public sharing link, or read a project's own settings, which hold its secret API token.",
      "The organization lists its projects by id and name; every other operation takes that id as `project_id`.",
      "A person's answer holds what PostHog has of them, including properties that can be personal data.",
      "Set `region` to `us` (`us.posthog.com`) or `eu` (`eu.posthog.com`) for your PostHog Cloud region; AI products, billing, data warehouse, workflows and messaging are excluded.",
      "It reaches only the projects and scopes the team's Personal API key (`phx_...`) was made for.",
    ],
    keySource: {
      url: "https://posthog.com/docs/api#private-endpoint-authentication",
      steps: [
        "Open Personal API keys in your PostHog user settings (`us.posthog.com/settings/user-api-keys` for US Cloud, or `eu.posthog.com/settings/user-api-keys` for EU Cloud) and create a key (`phx_...`).",
        "Choose the scopes the work needs (for example `organization:read`, `project:read`, `query:read`, `insight:read`, `feature_flag:write`) and the projects it may reach.",
        "Save `region` (`us` or `eu`) and `key` (`phx_...`) in your Duang team vault.",
      ],
    },
  },
  hosts: ["https://posthog.com"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "region",
        label: "Region",
        options: [
          { value: "us", label: "US Cloud (us.posthog.com)" },
          { value: "eu", label: "EU Cloud (eu.posthog.com)" },
        ],
      },
      { name: "key", label: "Personal API key", placeholder: "phx_..." },
    ],
    inject: [
      { in: "host", value: "{region}" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  },
  failure,
  operations: paged(),
};
