import { inGroup, type ProviderDefinition } from "@duang-ai/engine/definition";
import { appOperations } from "./apps";
import { logo } from "./logo";
import { machineOperations } from "./machines";
import { platformOperations } from "./platform";
import { postgresOperations } from "./postgres";
import { secretOperations } from "./secrets";
import { volumeOperations } from "./volumes";

// Fly.io's Machines API: a team's apps and what they run, read and changed with a token the team
// pastes. Fly.io gives OAuth apps only to the partners of its extensions program, with a `read`
// scope for signing in, so a token from `fly tokens create` is the way a team connects it. It is
// the team's own account: served only by the team's connection, and never priced.
//
// Everything the API documents (docs.fly.io/api/machines/openapi.json) except what takes or gives
// a credential: a call's request and response are stored, and a credential is not kept there. So
// there is no way to set an app secret's value, upload a custom certificate's private key, make a
// deploy or OIDC token, check a token, use an app's secret keys, or read or rotate a Postgres
// user's password; those stay with `fly`. Reading an app secret gives its digest, not its value.
//
// Written from the reference, not yet from recorded responses: record.ts records the reads, and
// with FLY_RECORD_WRITES the changes that undo themselves, and until it is run nothing here has
// been checked against Fly.io. The Managed Postgres changes cost money and are never recorded.
//
// A token only reads or changes what it was made for: `fly tokens create readonly` reads, and an
// organization token changes, so a refused write is the token's, not the definition's.

export const fly: ProviderDefinition = {
  name: "fly",
  meta: {
    title: "Fly.io",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's apps on Fly.io, their Machines, volumes and Postgres clusters.",
    homepage: "https://fly.io",
    ask: [
      {
        say: "List the Fly.io apps of our organization.",
        operation: "apps",
        sample: {
          input: { query: { org_slug: "acme" } },
          body: {
            total_apps: 3,
            apps: [
              {
                id: "app_x7k2m9q4w1",
                name: "acme-api",
                machine_count: 2,
                volume_count: 0,
                network: "default",
              },
              {
                id: "app_b3n8v5c2z6",
                name: "acme-web",
                machine_count: 3,
                volume_count: 0,
                network: "default",
              },
              {
                id: "app_h4j1t9r7y0",
                name: "acme-worker",
                machine_count: 1,
                volume_count: 1,
                network: "default",
              },
            ],
          },
        },
        reply:
          "## Fly.io apps in acme\n\n| App | Machines | Volumes |\n|---|---|---|\n| **acme-web** | 3 | 0 |\n| **acme-api** | 2 | 0 |\n| **acme-worker** | 1 | 1 |\n\nThat is 6 Machines across 3 apps, and **acme-worker** is the only one with a volume.\n\nWant me to check that all the Machines are running?",
      },
      {
        say: "Restart the Machine 148ed599e12e08 of acme-api.",
        operation: "restart-machine",
        sample: {
          input: {
            path: { app_name: "acme-api", machine_id: "148ed599e12e08" },
          },
          body: {},
        },
        reply:
          "Done. Machine **148ed599e12e08** of **acme-api** was restarted.\n\n- It was stopped with the default signal (SIGTERM), then started again\n- Fly.io reported no error\n\nIt may take a few seconds to come back. Want me to check its status?",
      },
    ],
    limits: [
      "It cannot read an app secret's value or set one: it sees only that the secret exists.",
      "It cannot read or change a Postgres user's password, or make deploy tokens.",
      "It can only change what the token the team connected may change.",
    ],
    documentation: "https://docs.fly.io/machines/api",
    // `personal` is every account's own organization, so the address is right for anyone; the page
    // switches to another organization from its top.
    keySource: {
      url: "https://fly.io/dashboard/personal/tokens",
      steps: [
        "Open Tokens. For another organization, switch to it at the top of the page.",
        "Create a token and copy the whole of it, including `FlyV1`.",
        "A token made with `fly tokens create readonly -o <org>` can only read; `fly tokens create org -o <org>` can change what the organization runs too.",
      ],
    },
  },
  hosts: ["https://api.machines.dev/v1"],
  headers: { Accept: "application/json" },
  failure: ({ response }) =>
    response.status === 403 ? "provider_rejected" : undefined,
  // A token from `fly tokens create` is `FlyV1 …`, and Fly.io takes it after `Bearer` as it is.
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: [
    ...inGroup("Apps", appOperations),
    ...inGroup("Machines", machineOperations),
    ...inGroup("Volumes", volumeOperations),
    ...inGroup("Secrets", secretOperations),
    ...inGroup("Platform", platformOperations),
    ...inGroup("Postgres", postgresOperations),
  ],
};
