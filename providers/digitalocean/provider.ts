import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// DigitalOcean: a team's Droplets, managed databases (without their users and connection details), Kubernetes clusters, App Platform apps, load balancers, domains and DNS records, firewalls, volumes, VPCs, snapshots, projects and monitoring, through the DigitalOcean API with a personal access token that a member makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against DigitalOcean with a credential.
// DigitalOcean answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's scopes do not allow, which is not the connection's to mend.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const next = at(response.body, "links", "pages", "next");
    if (typeof next !== "string") return null;
    const page = Number(new URL(next).searchParams.get("page"));
    return Number.isInteger(page) && page > 0
      ? { query: { ...input.query, page } }
      : null;
  },
};

export const digitalocean: ProviderDefinition = {
  name: "digitalocean",
  meta: {
    title: "DigitalOcean",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's DigitalOcean: Droplets, managed databases, Kubernetes, App Platform, load balancers, domains, firewalls, volumes and monitoring.",
    homepage: "https://www.digitalocean.com",
    documentation: "https://docs.digitalocean.com/reference/api",
    ask: [
      {
        say: "Which Droplets are running, and in which regions?",
        operation: "droplets-list",
      },
      {
        say: "Power cycle the Droplet named web-1.",
        operation: "droplet-actions-post",
      },
      {
        say: "Add an A record for staging.example.com pointing at 203.0.113.10.",
        operation: "domains-create-record",
      },
    ],
    limits: [
      "It cannot read a database's users, passwords or connection strings, a cluster's kubeconfig or credentials, or any API key or Spaces key.",
      "A Droplet's rebuild, resize and power actions are all one operation, droplet-actions-post, told apart by the type field.",
      "It reaches only the scopes the token was given.",
    ],
    keySource: {
      url: "https://cloud.digitalocean.com/account/api/tokens",
      steps: [
        "Open API in the control panel and generate a new personal access token.",
        "Choose Full Access, or custom scopes to limit what the Agent may do.",
        "Copy the token; DigitalOcean shows it once.",
      ],
    },
  },
  hosts: ["https://api.digitalocean.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(generated, "page", PAGES),
};
