import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// PlanetScale: a team's databases, branches, deploy requests, backups, schema changes, query insights, workflows and members, through PlanetScale's API with a service token that an admin makes and pastes. It is the team's own organization, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against PlanetScale with a credential.
// PlanetScale answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's access does not allow, which is not the connection's to mend. A list names its next page in `next_page`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const next = at(response.body, "next_page");
    return typeof next === "number"
      ? { query: { ...input.query, page: next } }
      : null;
  },
};

export const planetscale: ProviderDefinition = {
  name: "planetscale",
  meta: {
    title: "PlanetScale",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's PlanetScale: databases, branches, deploy requests, backups, schema changes, query insights, workflows and members.",
    homepage: "https://planetscale.com",
    documentation:
      "https://planetscale.com/docs/api/reference/getting-started-with-planetscale-api",
    ask: [
      {
        say: "Which databases does the organization have, and what are their latest deploy requests?",
        operation: "list-databases",
      },
      {
        say: "Open a deploy request from the add-index branch into main.",
        operation: "create-deploy-request",
      },
      {
        say: "Create a backup of the production branch before the migration.",
        operation: "create-backup",
      },
    ],
    limits: [
      "It cannot make, list or read a branch's passwords, or read a service token or an OAuth token.",
      "It cannot run SQL: queries go to the database's own connection, which needs a password.",
      "A service token reaches only the access it was granted in the organization.",
    ],
    keySource: {
      url: "https://app.planetscale.com",
      steps: [
        "Open the organization's Settings, then Service tokens, and create a token.",
        "Grant it only the access the Agent needs, such as read databases and deploy requests.",
        "Copy the token; PlanetScale shows it once.",
      ],
    },
  },
  hosts: ["https://api.planetscale.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(generated, "page", PAGES),
};
