import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// LaunchDarkly: a team's LaunchDarkly feature flags and their targeting in each environment, segments, experiments, metrics, approvals, release pipelines, audit log, members and teams, through LaunchDarkly's REST API with an access token that a member makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against LaunchDarkly with a credential.
// LaunchDarkly answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's role may not do, which is not the connection's to mend. Flags are changed with semantic patch or JSON patch bodies. The projects and environments, which are kept, carry the SDK keys of the environments.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const launchdarkly: ProviderDefinition = {
  name: "launchdarkly",
  meta: {
    title: "LaunchDarkly",
    topics: ["analytics"],
    kind: "app",
    logo,
    summary:
      "A team's LaunchDarkly: feature flags and targeting, segments, experiments, metrics, approvals, release pipelines, audit log and members.",
    homepage: "https://launchdarkly.com",
    documentation: "https://launchdarkly.com/docs/api",
    ask: [
      {
        say: "Is the new-checkout flag on in production, and who is targeted?",
        operation: "get-feature-flag",
      },
      {
        say: "Turn off the new-checkout flag in production.",
        operation: "patch-feature-flag",
      },
      {
        say: "Which flags have not been evaluated in the last 30 days?",
        operation: "get-feature-flag-status",
      },
    ],
    limits: [
      "The project and environment records it reads carry the environments' SDK keys, which are secret: they are returned as the provider sends them, and stored with the call.",
      "It cannot make or read access tokens, webhook secrets or an integration's credentials.",
      "Select Commercial (`app.launchdarkly.com`) or Federal (`app.launchdarkly.us`) to match your account.",
    ],
    keySource: {
      url: "https://app.launchdarkly.com/settings/authorization",
      steps: [
        "Open Account settings, then Authorization.",
        "Create an access token with a reader role, or a writer role if the Agent should change flags.",
        "Select your LaunchDarkly region (Commercial or Federal) and save the token here; LaunchDarkly shows it once.",
      ],
    },
  },
  hosts: ["https://app.launchdarkly.com", "https://app.launchdarkly.us"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "region",
        label: "Region",
        options: [
          {
            value: "app.launchdarkly.com",
            label: "Commercial (app.launchdarkly.com)",
          },
          {
            value: "app.launchdarkly.us",
            label: "Federal (app.launchdarkly.us)",
          },
        ],
      },
      { name: "key", label: "Access token", placeholder: "api-..." },
    ],
    inject: [
      { in: "host", value: "{region}", mode: "replace" },
      { in: "header", name: "Authorization", value: "{key}" },
    ],
  },
  failure,
  operations: operationsOf(generated),
};
