import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { type Generated, operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Neon: a team's Postgres projects, branches, databases, roles, compute endpoints, snapshots,
// backups and usage, and its organization's members, through Neon's API with an API key that a
// member makes and pastes. It is the team's own account, so it is served only by the team's
// connection, and is never priced or routed.
//
// The operations are Neon's own OpenAPI document (see generate.ts), read as a team's import of it
// is: each operation takes the document's parameters under their own names. What it leaves out is
// in generated/skipped.ts with the reason: what takes or gives a credential (a call's request and
// response are stored), which includes creating a project or a branch, whose answer holds the
// connection string and the roles' passwords.
//
// Written from the document: nothing here has been checked against Neon with a key. A key that
// Neon does not know is HTTP 401, which the engine reads as a refused credential by default. Neon
// answers 403 for what the key may not do, which is the key's and not the connection's to mend, so
// it is a rejection and the connection stays in use.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

/** The page size of a list that is not asked for one. */
const DEFAULT_LIMIT = 10;

/**
 * A list's answer says in `pagination.cursor` where its last entry is: the next page is asked for
 * after it, unless the page was not full.
 */
const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const cursor = at(response.body, "pagination", "cursor");
    const body = response.body;
    if (typeof cursor !== "string" || cursor === "" || typeof body !== "object")
      return null;
    const list = Object.values(body ?? {}).find(Array.isArray);
    const asked = input.query.limit;
    const size = typeof asked === "number" ? asked : DEFAULT_LIMIT;
    return Array.isArray(list) && list.length >= size
      ? { query: { ...input.query, cursor } }
      : null;
  },
};

/** A list that takes `cursor` is given the paging; nothing else is. */
function paged(): OperationDefinition[] {
  return operationsOf(generated).map((operation, index) => {
    const one = generated[index] as Generated;
    const properties = (one.input.properties ?? {}) as Record<string, unknown>;
    return one.method === "GET" &&
      properties.cursor !== undefined &&
      one.fields.cursor === "query"
      ? { ...operation, pagination: PAGES }
      : operation;
  });
}

export const neon: ProviderDefinition = {
  name: "neon",
  meta: {
    title: "Neon",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Neon Postgres: projects, branches, databases, compute endpoints, snapshots and backups, usage, and the organization's members.",
    homepage: "https://neon.com",
    documentation: "https://api-docs.neon.tech",
    ask: [
      {
        say: "Which of our Neon projects use the most compute this month?",
        operation: "list-projects",
      },
      {
        say: "Suspend the compute endpoint of the staging branch.",
        operation: "suspend-project-endpoint",
      },
      {
        say: "Take a snapshot of the main branch before the migration.",
        operation: "create-snapshot",
      },
    ],
    limits: [
      "It cannot make or show a password, an API key or a connection string, so it cannot create a project or a branch: Neon's answer to those holds the roles' passwords.",
      "It cannot read or set the secrets of Auth's providers, or the credentials of storage and Realtime.",
      "It reaches only the projects and organizations the team's API key can see.",
    ],
    keySource: {
      url: "https://console.neon.tech/app/settings/api-keys",
      steps: [
        "Open Account settings and go to API keys.",
        "Create a personal key, or an organization key to reach only that organization.",
        "Copy the key; Neon shows it once.",
      ],
    },
  },
  hosts: ["https://console.neon.tech/api/v2"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(),
};
