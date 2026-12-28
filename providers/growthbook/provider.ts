import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// GrowthBook: a team's GrowthBook feature flags and their rules, experiments and their results, metrics, data sources, dimensions, saved groups, projects, environments and members, through GrowthBook Cloud's REST API with a secret key that an admin makes and pastes. It is the team's own organization, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against GrowthBook with a credential.
// GrowthBook answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for what the key's role may not do, which is not the connection's to mend. A list names its next page in `nextOffset` when `hasMore` is true.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const next = at(response.body, "nextOffset");
    return at(response.body, "hasMore") === true && typeof next === "number"
      ? { query: { ...input.query, offset: next } }
      : null;
  },
};

export const growthbook: ProviderDefinition = {
  name: "growthbook",
  meta: {
    title: "GrowthBook",
    topics: ["analytics"],
    kind: "app",
    logo,
    summary:
      "A team's GrowthBook: feature flags and rules, experiments and results, metrics, data sources, saved groups, projects and members.",
    homepage: "https://www.growthbook.io",
    documentation: "https://docs.growthbook.io/api",
    ask: [
      {
        say: "Which experiments are running, and which have reached significance?",
        operation: "list-experiments",
      },
      {
        say: "Stop experiment exp_abc123 and release the winning variation.",
        operation: "post-experiment-stop",
      },
      {
        say: "Show the results of experiment exp_abc123.",
        operation: "get-experiment-results",
      },
    ],
    limits: [
      "It cannot make or read API keys, SDK connections' signing keys or webhook secrets.",
      "It reaches GrowthBook Cloud only; a self-hosted GrowthBook has an address of its own.",
      "It acts with the role of the secret key, and a read-only key cannot write.",
    ],
    keySource: {
      url: "https://app.growthbook.io/account/personal-access-tokens",
      steps: [
        "Open Settings, then API Keys, and create a secret key with the role the Agent needs.",
        "Or create a personal access token on the account page.",
        "Copy the key; GrowthBook shows it once.",
      ],
    },
  },
  hosts: ["https://api.growthbook.io"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(generated, "offset", PAGES),
};
