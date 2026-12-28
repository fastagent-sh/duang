import type {
  OperationDefinition,
  ProviderDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Axiom: a team's Axiom organization: APL queries over logs, events and traces, MPL metrics
// queries and metrics metadata, plus datasets and their fields, correlations, monitors and their
// history, dashboards, annotations, labels, views, starred queries, virtual and map fields, users,
// roles and groups, through Axiom's management API (v2 on `api.axiom.co`) and regional edge query
// API (v1 on `{region}` edge hosts) with an API token that a member makes and pastes. It is the
// team's own account, so it is served only by the team's connection, and is never priced or
// routed. It does not ingest events or stream batch SSE queries.
//
// The operations are the provider's own API descriptions (see generate.ts), read as a team's
// import of them is: each operation takes the document's parameters under their own names. What is
// left out is in generated/skipped.ts with the reason: what takes or gives a credential, since a
// call's request and response are stored, what streams SSE, and what the provider says is on its
// way out.
//
// Edge query operations (`/v1/query/...`) route to the team's selected edge deployment
// (`us-east-1.aws.edge.axiom.co` or `eu-central-1.aws.edge.axiom.co`) via provider-level
// `in: "host"` (`mode: "replace"`), while management operations (`/v2/...`) override
// `operation.auth.inject` to omit host replacement and hit `https://api.axiom.co` directly.
//
// Written from the documents: nothing here has been checked against Axiom with a credential.
// Axiom answers 401 for a token it does not know, which the engine reads as a refused credential
// by default, and 403 for what the token's scopes do not allow, which is not the connection's to
// mend.

const API = "https://api.axiom.co";
const US_EDGE = "https://us-east-1.aws.edge.axiom.co";
const EU_EDGE = "https://eu-central-1.aws.edge.axiom.co";

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

/**
 * Management API (`/v2/...`) operations live exclusively on `https://api.axiom.co` and answer
 * HTTP 404 on regional edge hosts. Their `operation.auth.inject` omits `{region}` host replacement
 * so requests always hit `https://api.axiom.co` directly.
 */
const MANAGEMENT_AUTH = {
  inject: [
    { in: "header" as const, name: "Authorization", value: "Bearer {key}" },
  ],
};

/** Routes `/v1/query/...` operations to the team's edge deployment and `/v2/...` to `api.axiom.co`. */
function operations(): OperationDefinition[] {
  return operationsOf(generated).map((operation) =>
    operation.request.path.startsWith("/v1/query/")
      ? {
          ...operation,
          // `generate-openapi.ts` only honors `read` overrides on POST; `OPTIONS /v1/query/_mpl`
          // returns the MPL language specification and performs no mutation.
          ...(operation.request.method === "OPTIONS"
            ? { effect: "read" as const }
            : {}),
          request: { ...operation.request, baseUrl: US_EDGE },
        }
      : { ...operation, auth: MANAGEMENT_AUTH },
  );
}

export const axiom: ProviderDefinition = {
  name: "axiom",
  meta: {
    title: "Axiom",
    topics: ["monitoring"],
    kind: "app",
    logo,
    summary:
      "A team's Axiom: APL log and event queries, MPL metrics queries, datasets, fields, monitors, dashboards, annotations, labels and views.",
    homepage: "https://axiom.co",
    documentation: "https://axiom.co/docs/restapi/introduction",
    ask: [
      {
        say: "Show the last 20 error logs from the production dataset.",
        operation: "query-apl",
      },
      {
        say: "Which monitors are firing right now?",
        operation: "get-monitors",
      },
      {
        say: "Mark the 14:05 deploy on the logs dataset.",
        operation: "create-annotation",
      },
    ],
    limits: [
      "Deleting or trimming a dataset destroys its events, and cannot be undone.",
      "It cannot make, read or delete API tokens, or read notifiers' secrets.",
      "It does not ingest events or run batch SSE query streams.",
      "Select your organization's edge deployment (`us-east-1.aws.edge.axiom.co` or `eu-central-1.aws.edge.axiom.co`) for APL and MPL queries; management endpoints always route to `api.axiom.co`.",
    ],
    keySource: {
      url: "https://app.axiom.co/settings/api-tokens",
      steps: [
        "Open Settings, then API tokens.",
        "Create a token with only the scopes the team needs (include query permissions for APL and MPL queries).",
        "Select your organization's edge deployment (US East 1 or EU Central 1) and paste the token here; Axiom shows it once.",
      ],
    },
  },
  hosts: [API, US_EDGE, EU_EDGE],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "region",
        label: "Edge deployment",
        options: [
          {
            value: "us-east-1.aws.edge.axiom.co",
            label: "US East 1 — AWS (us-east-1.aws.edge.axiom.co)",
          },
          {
            value: "eu-central-1.aws.edge.axiom.co",
            label: "EU Central 1 — AWS (eu-central-1.aws.edge.axiom.co)",
          },
        ],
      },
      { name: "key", label: "API token", placeholder: "xaat-..." },
    ],
    inject: [
      { in: "host", value: "{region}", mode: "replace" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  },
  failure,
  operations: operations(),
};
