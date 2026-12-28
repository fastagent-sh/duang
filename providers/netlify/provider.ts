import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { type Generated, LINK_PAGES, operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Netlify: a team's sites, deploys, DNS zones and records, forms and submissions, functions' logs, split tests, domains, members and builds, through Netlify's API with a personal access token that a member makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Netlify with a credential.
// Netlify answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's account may not do, which is not the connection's to mend. A list names its next page in the Link header.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const netlify: ProviderDefinition = {
  name: "netlify",
  meta: {
    title: "Netlify",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Netlify: sites, deploys and rollbacks, DNS zones and records, forms and submissions, split tests, domains and members.",
    homepage: "https://www.netlify.com",
    documentation: "https://open-api.netlify.com",
    ask: [
      {
        say: "Which of our Netlify sites failed their latest deploy?",
        operation: "list-sites",
      },
      {
        say: "Roll the marketing site back to its previous deploy.",
        operation: "rollback-site-deploy",
      },
      {
        say: "Add a TXT record to example.com for domain verification.",
        operation: "create-dns-record",
      },
    ],
    limits: [
      "It cannot read or set a site's environment variables, build hooks, deploy keys or access tokens. A site's own record does carry its password-protection password.",
      "It cannot upload files for a deploy; it starts, cancels, locks and rolls back deploys that Netlify builds.",
      "It reaches only the sites and accounts the token's owner can see.",
    ],
    keySource: {
      url: "https://app.netlify.com/user/applications#personal-access-tokens",
      steps: [
        "Open User settings, then Applications.",
        "Under Personal access tokens, create a new token and name it.",
        "Copy the token; Netlify shows it once.",
      ],
    },
  },
  hosts: ["https://api.netlify.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated).map((operation, index) =>
    (generated[index] as Generated).method === "GET" &&
    (generated[index] as Generated).fields.page !== undefined
      ? { ...operation, pagination: LINK_PAGES }
      : operation,
  ),
};
