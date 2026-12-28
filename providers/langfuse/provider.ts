import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Langfuse: a team's LLM traces and observations, scores, prompts and their versions, datasets, evaluators, sessions, models and comments, through Langfuse's public API with a project's key pair that a member makes and pastes. One key pair reaches one project, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Langfuse with a credential.
// Langfuse answers 401 for a key pair it does not know, which the engine reads as a refused credential by default, and 403 for what the project may not do, which is not the connection's to mend. A project lives in one region, and a key pair reaches only its own: for the US or HIPAA region, call that region's host.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const langfuse: ProviderDefinition = {
  name: "langfuse",
  meta: {
    title: "Langfuse",
    topics: ["monitoring"],
    kind: "app",
    logo,
    summary:
      "A team's Langfuse project: traces, observations, scores, prompts and versions, datasets, evaluators, sessions and models.",
    homepage: "https://langfuse.com",
    documentation: "https://api.reference.langfuse.com",
    ask: [
      {
        say: "Which LLM generations errored or were slowest in the last day?",
        operation: "observations-get-many",
      },
      {
        say: "Create a new version of the support prompt with this text.",
        operation: "prompts-create",
      },
      {
        say: "Score trace 1f3a with a 1 for helpfulness.",
        operation: "scores-create",
      },
    ],
    limits: [
      "It reaches one project and one region: select EU (`cloud.langfuse.com`), US (`us.cloud.langfuse.com`), or HIPAA (`hipaa.cloud.langfuse.com`) to match your project.",
      "It cannot make, list or read API keys, or the secrets of LLM connections and integrations.",
      "It does not reach a self-hosted Langfuse, whose address is its own.",
    ],
    keySource: {
      url: "https://cloud.langfuse.com",
      steps: [
        "Open your Langfuse region dashboard (EU, US, or HIPAA), then project Settings > API Keys.",
        "Create a new key pair.",
        "Select your region and save both the public key and secret key here; Langfuse shows the secret key once.",
      ],
    },
  },
  hosts: [
    "https://cloud.langfuse.com",
    "https://us.cloud.langfuse.com",
    "https://hipaa.cloud.langfuse.com",
  ],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "region",
        label: "Region",
        options: [
          {
            value: "cloud.langfuse.com",
            label: "EU Cloud (cloud.langfuse.com)",
          },
          {
            value: "us.cloud.langfuse.com",
            label: "US Cloud (us.cloud.langfuse.com)",
          },
          {
            value: "hipaa.cloud.langfuse.com",
            label: "HIPAA Cloud (hipaa.cloud.langfuse.com)",
          },
        ],
      },
      {
        name: "publicKey",
        secret: false,
        label: "Public key",
        placeholder: "pk-lf-...",
      },
      {
        name: "secretKey",
        secret: true,
        label: "Secret key",
        placeholder: "sk-lf-...",
      },
    ],
    inject: [
      { in: "host", value: "{region}", mode: "replace" },
      { in: "basic", username: "{publicKey}", password: "{secretKey}" },
    ],
  },
  failure,
  operations: operationsOf(generated),
};
