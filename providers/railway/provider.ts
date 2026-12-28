import {
  at,
  type InputData,
  inGroup,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { accountOperations } from "./account";
import { agentsOperations } from "./agents";
import { deploymentsOperations } from "./deployments";
import { environmentsOperations } from "./environments";
import { integrationsOperations } from "./integrations";
import { logo } from "./logo";
import { networkingOperations } from "./networking";
import { observabilityOperations } from "./observability";
import { platformOperations } from "./platform";
import { projectsOperations } from "./projects";
import { servicesOperations } from "./services";
import { storageOperations } from "./storage";
import { templatesOperations } from "./templates";
import { variablesOperations } from "./variables";
import { workspacesOperations } from "./workspaces";

// Railway's public API, which is GraphQL: one endpoint, and every operation is one field, which
// a request names in a document of one query or mutation, with its arguments as variables. A team connects it with a workspace token, which Railway
// makes to be shared with a team and which reaches that workspace and nothing else. It is the
// team's own account: served only by the team's connection, and never priced.
//
// Everything the schema has (backboard.railway.com/graphql/v2 answers introspection without a
// token) except what takes or gives a credential, what is a person's own sign-in, and Railway's
// own tooling: a call's request and response are stored, and a credential is not kept there. So
// there is no way to read or set a variable's value, to apply an environment's configuration (it
// holds its variables), to make or list a token, or to read a database's password; those stay with
// the dashboard and `railway`. Fields that hold such values are left out of every answer.
// providers/railway/generate.ts writes the operations and says what it left out and why.
//
// Written from the schema, not yet from recorded responses. Railway checks a document against its
// schema before it checks who asks, so each was sent once without a token and none was refused
// as invalid; what a token's answer looks like has not been checked, and the examples are made up
// to fit the schema.
//
// A token that is wrong, or is not allowed to do what a call asks, is answered with HTTP 200 and
// `Not Authorized` in `errors`, and one that cannot see a resource is answered as `<Thing> not
// found`. Railway does not tell those apart, so only the first is read as a refused credential.
// A workspace token cannot call what belongs to a person, such as the account's own details.
/** A request to an operation: the document of its example, with these variables. */
function asked(
  operations: readonly OperationDefinition[],
  name: string,
  variables: Readonly<Record<string, Json>>,
): InputData {
  const example = operations.find((one) => one.name === name)?.examples?.[0];
  const query = at(example?.input.body, "query");
  if (typeof query !== "string") throw new Error(`Railway has no ${name}`);
  return { body: { query, variables } };
}

export const railway: ProviderDefinition = {
  name: "railway",
  meta: {
    title: "Railway",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A workspace's projects on Railway: services, environments, deployments, domains and volumes.",
    homepage: "https://railway.com",
    ask: [
      {
        say: "Show me the projects in our Railway workspace.",
        operation: "projects",
        sample: {
          input: asked(projectsOperations, "projects", { first: 3 }),
          body: {
            data: {
              projects: {
                edges: [
                  {
                    node: {
                      id: "00000000-0000-4000-8000-000000000022",
                      name: "acme-platform",
                      environments: {
                        edges: [
                          { node: { name: "production" } },
                          { node: { name: "staging" } },
                        ],
                      },
                      services: {
                        edges: [
                          { node: { name: "web" } },
                          { node: { name: "api" } },
                        ],
                      },
                    },
                  },
                  {
                    node: {
                      id: "00000000-0000-4000-8000-000000000050",
                      name: "acme-docs",
                      environments: {
                        edges: [{ node: { name: "production" } }],
                      },
                      services: { edges: [{ node: { name: "docs" } }] },
                    },
                  },
                ],
              },
            },
          },
        },
        reply:
          "## Projects in your Railway workspace\n\n| Project | Environments | Services |\n|---|---|---|\n| **acme-platform** | production, staging | web, api |\n| **acme-docs** | production | docs |\n\nTwo projects and three services in all. **acme-platform** is the larger one, with two environments.\n\nWant me to show the latest deployment of any of them?",
      },
      {
        say: "Why did the last deployment of api fail? Look at its logs.",
        operation: "deployment-logs",
        sample: {
          input: asked(deploymentsOperations, "deployment-logs", {
            deploymentId: "00000000-0000-4000-8000-000000000038",
            limit: 5,
          }),
          body: {
            data: {
              deploymentLogs: [
                {
                  timestamp: "2026-11-10T09:14:02.113Z",
                  severity: "info",
                  message: "Starting Container",
                },
                {
                  timestamp: "2026-11-10T09:14:03.540Z",
                  severity: "info",
                  message: "> node dist/server.js",
                },
                {
                  timestamp: "2026-11-10T09:14:05.871Z",
                  severity: "error",
                  message: "Error: connect ECONNREFUSED 10.0.0.5:5432",
                },
                {
                  timestamp: "2026-11-10T09:14:08.902Z",
                  severity: "error",
                  message: "Database connection failed after 3 retries",
                },
                {
                  timestamp: "2026-11-10T09:14:08.950Z",
                  severity: "error",
                  message: "Container exited with code 1",
                },
              ],
            },
          },
        },
        reply:
          "## Why the last deployment failed\n\nIt crashed on startup because it **could not reach its database**.\n\n1. 09:14:02 The container started and ran `node dist/server.js`\n2. 09:14:05 `connect ECONNREFUSED 10.0.0.5:5432`: the database refused the connection\n3. 09:14:08 It gave up after 3 retries\n4. 09:14:08 The container exited with code 1\n\n**Likely cause:** nothing is accepting connections at 10.0.0.5:5432, so the database service is stopped, or the address the app uses is wrong.\n\nWant me to check that the database service is running?",
      },
      {
        say: "Redeploy the web service in production.",
        operation: "deployment-redeploy",
        sample: {
          input: asked(deploymentsOperations, "deployment-redeploy", {
            id: "00000000-0000-4000-8000-000000000002",
          }),
          body: {
            data: {
              deploymentRedeploy: {
                id: "00000000-0000-4000-8000-000000000051",
                status: "INITIALIZING",
                createdAt: "2026-11-10T09:30:12.004Z",
                canRedeploy: true,
              },
            },
          },
        },
        reply:
          "Done. A new deployment of **web** in **production** has started.\n\n- **Deployment:** 00000000-0000-4000-8000-000000000051\n- **Status:** initializing\n- **Started:** 09:30 on 10 Nov 2026\n\nIt is building now. Want me to watch it until it is live?",
      },
    ],
    limits: [
      "It cannot read or set a variable's value.",
      "It cannot make or list tokens, or read a database's password.",
      "It reaches only the workspace the team's token was made for.",
    ],
    documentation: "https://docs.railway.com/integrations/api",
    keySource: {
      url: "https://railway.com/account/tokens",
      steps: [
        "Open Tokens in your account settings and create a token.",
        "Choose the workspace the team works in. Do not choose no workspace: that is an account token, which reaches every workspace and your own projects.",
        "Copy the token; Railway shows it once.",
      ],
    },
  },
  hosts: ["https://backboard.railway.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure: ({ response }) => {
    if (at(response.body, "errors", 0, "message") === "Not Authorized") {
      return "credential_refused";
    }
    return response.status === 403 ? "provider_rejected" : undefined;
  },
  operations: [
    ...inGroup("Projects", projectsOperations),
    ...inGroup("Services", servicesOperations),
    ...inGroup("Environments", environmentsOperations),
    ...inGroup("Deployments", deploymentsOperations),
    ...inGroup("Networking", networkingOperations),
    ...inGroup("Storage", storageOperations),
    ...inGroup("Variables", variablesOperations),
    ...inGroup("Templates", templatesOperations),
    ...inGroup("Observability", observabilityOperations),
    ...inGroup("Workspaces", workspacesOperations),
    ...inGroup("Account", accountOperations),
    ...inGroup("Integrations", integrationsOperations),
    ...inGroup("Agents", agentsOperations),
    ...inGroup("Platform", platformOperations),
  ],
};
