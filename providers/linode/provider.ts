import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Linode: a team's Linode (Akamai) cloud: instances and their disks, configs, backups and snapshots, volumes, NodeBalancers, firewalls, domains and records, VPCs, managed databases, Kubernetes clusters, images, IP addresses, support tickets and events, through the Linode API (version 4) with a personal access token that a member makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Linode with a credential.
// Linode answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's scopes or the user's grants do not allow, which is not the connection's to mend. A list names its pages in `pages` with `page` as the query.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const page = at(response.body, "page");
    const pages = at(response.body, "pages");
    return typeof page === "number" && typeof pages === "number" && page < pages
      ? { query: { ...input.query, page: page + 1 } }
      : null;
  },
};

export const linode: ProviderDefinition = {
  name: "linode",
  meta: {
    title: "Linode",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Linode: instances, volumes, NodeBalancers, firewalls, domains and records, VPCs, databases, Kubernetes clusters and events.",
    homepage: "https://www.linode.com",
    documentation: "https://techdocs.akamai.com/linode-api/reference/api",
    ask: [
      {
        say: "Which Linode instances are running, and in which regions?",
        operation: "get-linode-instances",
      },
      {
        say: "Reboot the instance named web-1.",
        operation: "post-reboot-linode-instance",
      },
      { say: "List the DNS records of example.com.", operation: "get-domains" },
    ],
    limits: [
      "It cannot make or read personal access tokens, API tokens, OAuth client secrets, object storage keys, or a database's or an instance's root password.",
      "Creating an instance takes a root password or SSH keys, which are credentials, so an instance is not created here.",
      "It reaches only the account the token belongs to, with the scopes the token was given.",
    ],
    keySource: {
      url: "https://cloud.linode.com/profile/tokens",
      steps: [
        "Open My Profile, then API Tokens, and create a personal access token.",
        "Choose only the scopes the Agent needs, and an expiry.",
        "Copy the token; Linode shows it once.",
      ],
    },
  },
  hosts: ["https://api.linode.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(generated, "page", PAGES),
};
