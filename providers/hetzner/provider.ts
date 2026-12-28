import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Hetzner Cloud: a team's servers, volumes, networks, firewalls, load balancers, floating and primary IPs, images, SSH keys (the public ones), certificates and placement groups, through the Hetzner Cloud API with an API token that a member makes and pastes. It is the team's own project, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Hetzner Cloud with a credential.
// One token reaches one project. Hetzner answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token may not do (a read-only token), which is not the connection's to mend.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const next = at(response.body, "meta", "pagination", "next_page");
    return typeof next === "number"
      ? { query: { ...input.query, page: next } }
      : null;
  },
};

export const hetzner: ProviderDefinition = {
  name: "hetzner",
  meta: {
    title: "Hetzner Cloud",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Hetzner Cloud project: servers, volumes, networks, firewalls, load balancers, IPs, images and certificates.",
    homepage: "https://www.hetzner.com/cloud",
    documentation: "https://docs.hetzner.cloud",
    ask: [
      {
        say: "Which servers are running in the project, and what do they cost?",
        operation: "list-servers",
      },
      { say: "Reboot the server named web-1.", operation: "reboot-server" },
      {
        say: "Open port 443 on the firewall for the web servers.",
        operation: "set-firewall-rules",
      },
    ],
    limits: [
      "It cannot reset a server's root password, enable rescue mode or open a console, since those give a password.",
      "It cannot make or read the API token itself.",
      "One token reaches one project; connect another token for another project.",
    ],
    keySource: {
      url: "https://console.hetzner.cloud/projects",
      steps: [
        "Open the project, then Security and API tokens.",
        "Generate a token with Read & Write, or Read only if the Agent should not change anything.",
        "Copy the token; Hetzner shows it once.",
      ],
    },
  },
  hosts: ["https://api.hetzner.cloud/v1"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(generated, "page", PAGES),
};
