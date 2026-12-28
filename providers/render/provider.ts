import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { type Generated, operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Render: a team's web services, static sites, workers, cron jobs, Postgres and Key Value
// databases, deploys, custom domains, disks, environments and projects, through Render's API with
// an API key that a member makes and pastes. It is the team's own account, so it is served only by
// the team's connection, and is never priced or routed.
//
// The operations are Render's own OpenAPI document (see generate.ts), read as a team's import of
// it is: each operation takes the document's parameters under their own names. What it leaves out
// is in generated/skipped.ts with the reason: what takes or gives a credential (a call's request
// and response are stored), and what is not about a team's services.
//
// Written from the document: nothing here has been checked against Render with a key. A key that
// Render does not know is HTTP 401, which the engine reads as a refused credential by default.
// Render answers 403 for what the key's account may not do, which is the account's and not the
// connection's to mend, so it is a rejection and the connection stays in use.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

/** The page size of a list that is not asked for one. */
const DEFAULT_LIMIT = 20;

/**
 * A list is an array whose entries each carry a `cursor`: the next page is asked for after the
 * last one's, unless the page was not full.
 */
const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const body = response.body;
    if (!Array.isArray(body) || body.length === 0) return null;
    const cursor = at(body[body.length - 1], "cursor");
    const asked = input.query.limit;
    const size = typeof asked === "number" ? asked : DEFAULT_LIMIT;
    return typeof cursor === "string" && body.length >= size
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

export const render: ProviderDefinition = {
  name: "render",
  meta: {
    title: "Render",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Render account: services, deploys, custom domains, Postgres and Key Value, disks, cron jobs, projects and environments.",
    homepage: "https://render.com",
    documentation: "https://render.com/docs/api",
    ask: [
      {
        say: "Which of our Render services are suspended or failing?",
        operation: "list-services",
      },
      {
        say: "Deploy the latest commit of the API service, and clear its build cache.",
        operation: "create-deploy",
      },
      {
        say: "Roll the web service back to its previous deploy.",
        operation: "rollback-deploy",
      },
    ],
    limits: [
      "It cannot read or set an environment variable's value or a secret file's contents, or give a database's connection string or user password. A variable is only removed.",
      "It cannot make a webhook, a log or metrics stream, or a registry credential, which take a secret or a token.",
      "It does not reach Sandboxes, which run code.",
      "It reaches only the workspaces the team's API key can see.",
    ],
    keySource: {
      url: "https://dashboard.render.com/u/settings#api-keys",
      steps: [
        "Open Account Settings and go to API Keys.",
        "Create an API key and name it.",
        "Copy the key; Render shows it once. It reaches every workspace its owner is in.",
      ],
    },
  },
  hosts: ["https://api.render.com/v1"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(),
};
