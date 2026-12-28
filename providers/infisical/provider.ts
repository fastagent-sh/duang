import {
  at,
  type Json,
  type ProviderDefinition,
  type TokenExchangeAnswer,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Infisical: the structure around a team's secrets in Infisical: organizations and their roles, projects, their users, groups, machine identities and roles, environments, folders, tags, secret imports, project templates, and the audit log, through Infisical's API using Universal Auth (`POST https://{region}.infisical.com/api/v1/auth/universal-auth/login`) with a Machine Identity's Client ID and Client Secret, automatically exchanged and renewed by the vault. It never reads or writes a secret's value, a connection's credentials or a key. It is the team's own organization, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Infisical with a credential.
// Infisical answers 401 for a token it does not know or has expired, which the engine reads as a refused credential by default, and 403 for what the identity's role does not allow, which is not the connection's to mend. A team's connection supplies `region` (`us` or `eu`) alongside Universal Auth credentials so both token exchange and API calls route to `us.infisical.com` or `eu.infisical.com`. Some operations appear twice, under the older name of their path.

function extractInfisicalToken(
  body: Json,
  status: number,
): TokenExchangeAnswer {
  if (status === 400 || status === 401 || status === 403)
    return { kind: "refused" };
  const accessToken = at(body, "accessToken");
  const expiresIn = at(body, "expiresIn");
  if (typeof accessToken === "string" && accessToken !== "") {
    return {
      kind: "token",
      token: accessToken,
      expiresIn:
        typeof expiresIn === "number" &&
        Number.isFinite(expiresIn) &&
        expiresIn > 0
          ? expiresIn
          : 7200,
    };
  }
  return { kind: "unavailable" };
}

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const infisical: ProviderDefinition = {
  name: "infisical",
  meta: {
    title: "Infisical",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "The structure around a team's Infisical secrets: projects, environments, folders, users, groups, machine identities, roles and audit logs.",
    homepage: "https://infisical.com",
    documentation:
      "https://infisical.com/docs/api-reference/overview/introduction",
    ask: [
      {
        say: "Who changed access to the production project this week? Read the audit log.",
        operation: "list-organization-audit-logs",
      },
      {
        say: "Add a staging2 environment to the web project.",
        operation: "create-environment",
      },
      {
        say: "Which machine identities does the web project have?",
        operation: "list-project-machine-identities",
      },
    ],
    limits: [
      "It never reads or writes a secret's value, a connection's credentials, an auth method's client secret or a token: only the structure around them.",
      "Select US (`us.infisical.com`) or EU (`eu.infisical.com`) for Infisical Cloud; self-hosted Infisical is not reached.",
      "It acts as the Machine Identity whose Universal Auth credentials are stored, with that identity's role.",
    ],
    keySource: {
      url: "https://app.infisical.com/organization/access-management",
      steps: [
        "Open Access Control > Machine Identities in your Infisical Cloud region and create an identity with the needed role.",
        "Add a Universal Auth method, copy the Client ID, and create a Client Secret.",
        "Select US or EU Cloud and save Client ID and Client Secret here; Duang exchanges and renews access tokens automatically.",
      ],
    },
  },
  hosts: ["https://infisical.com"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "region",
        label: "Region",
        options: [
          { value: "us", label: "US Cloud (us.infisical.com)" },
          { value: "eu", label: "EU Cloud (eu.infisical.com)" },
        ],
      },
      { name: "clientId", secret: false, label: "Client ID" },
      { name: "clientSecret", secret: true, label: "Client Secret" },
    ],
    tokenExchange: {
      url: "https://infisical.com/api/v1/auth/universal-auth/login",
      hostPrefix: "{region}",
      method: "POST",
      format: "form",
      body: {
        clientId: "{clientId}",
        clientSecret: "{clientSecret}",
      },
      extract: extractInfisicalToken,
    },
    inject: [
      { in: "host", value: "{region}" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  },
  failure,
  operations: operationsOf(generated),
};
