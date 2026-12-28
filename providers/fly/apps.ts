import type { OperationDefinition } from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { CURSOR_PAGES } from "./shared";

export const appOperations: readonly OperationDefinition[] = [
  {
    name: "apps",
    meta: {
      summary: "The apps of a Fly.io organization.",
      description:
        "Each app's `name`, which the other operations take, with how many Machines and volumes it has. `org_slug` is the organization's slug, `personal` for the account's own. Without `limit` every app comes in one response; with it they come in pages, and `cursor` is the previous page's `next_cursor`.",
    },
    examples: [
      {
        input: { query: { org_slug: "personal" } },
      },
    ],
    effect: "read",
    input: parameters({
      query: {
        org_slug: {
          type: "string",
          description: "The org slug, or 'personal', to filter apps",
        },
        app_role: {
          type: "string",
          description: "Filter apps by role",
        },
        limit: {
          type: "integer",
          description:
            "The number of apps to fetch (must be between 1 and 5000).",
        },
        cursor: {
          type: "string",
          description: "Value of next_cursor from the previous page.",
        },
      },
      required: ["org_slug"],
    }),
    output: {
      type: "object",
      properties: {
        total_apps: {
          type: "integer",
        },
        next_cursor: {
          type: "string",
        },
        apps: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: {
                type: "string",
              },
              name: {
                type: "string",
              },
              machine_count: {
                type: "integer",
              },
              volume_count: {
                type: "integer",
              },
              network: {
                type: "string",
              },
            },
            required: ["name"],
          },
        },
      },
      required: ["apps"],
    },
    pagination: CURSOR_PAGES,
    request: {
      method: "GET",
      path: "/apps",
    },
  },
  {
    name: "app",
    meta: {
      summary: "One Fly.io app: its status and its organization.",
      description:
        "The app's `status` and the organization it belongs to. An app that does not exist, or that the token cannot see, is refused.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app" } },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
      },
    }),
    output: {
      type: "object",
      properties: {
        id: {
          type: "string",
        },
        name: {
          type: "string",
        },
        status: {
          type: "string",
        },
        organization: {
          type: "object",
          properties: {
            name: {
              type: "string",
            },
            slug: {
              type: "string",
            },
          },
        },
      },
      required: ["name"],
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}",
    },
  },
  {
    name: "create-app",
    meta: {
      summary: "Create a Fly.io app.",
      description:
        "Creates an empty app, with no Machines, in an organization. `name` is unique across Fly.io and `org_slug` is `personal` for the account's own organization. `fly/create-machine` then puts a Machine in it.",
    },
    examples: [
      {
        input: { body: { name: "my-new-app", org_slug: "personal" } },
      },
    ],
    effect: "write",
    input: parameters({
      body: {
        type: "object",
        properties: {
          enable_subdomains: {
            type: "boolean",
            description:
              "Request a wildcard TLS certificate for *.svc.<app-name>.fly.dev.",
          },
          name: {
            type: "string",
            description: "Globally unique name for the app.",
          },
          network: {
            type: "string",
            description:
              "Name of the organization's private network to attach the app to.",
          },
          org_slug: {
            type: "string",
            description:
              'Slug of the organization that will own the app, or "personal" for your personal organization.',
          },
        },
        required: ["name", "org_slug"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps",
    },
  },
  {
    name: "delete-app",
    meta: {
      summary: "Destroy a Fly.io app, with its Machines and volumes.",
      description:
        "Destroys the app and what belongs to it, asynchronously: the answer is that it was accepted, and the app is gone a moment later. It cannot be undone.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app" } },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
      },
    }),
    request: {
      method: "DELETE",
      path: "/apps/{app_name}",
    },
  },
  {
    name: "certificates",
    meta: {
      summary: "The TLS certificates of an app's hostnames.",
      description:
        "Each hostname with a certificate request or a certificate, and whether it is configured. `filter` keeps the hostnames that contain it. A long list comes in pages: pass `limit`, and `cursor` from the previous page.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app" } },
      },
      {
        input: {
          path: { app_name: "my-app" },
          query: { filter: "example.com" },
        },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
      },
      query: {
        filter: {
          type: "string",
          description: "Hostname filter (substring match)",
        },
        cursor: {
          type: "string",
          description: "Pagination cursor from previous response",
        },
        limit: {
          type: "integer",
          description: "Number of results per page (default 25, max 500)",
        },
      },
    }),
    output: {
      type: "object",
      properties: {
        next_cursor: {
          type: "string",
        },
        total_count: {
          type: "integer",
        },
      },
    },
    pagination: CURSOR_PAGES,
    request: {
      method: "GET",
      path: "/apps/{app_name}/certificates",
    },
  },
  {
    name: "certificate",
    meta: {
      summary:
        "One hostname's certificate: its status and the DNS records it needs.",
      description:
        "Whether the certificate is issued, what validation is pending, and the DNS records the hostname must have. It reads what Fly.io last found; `fly/check-certificate` looks at DNS again.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", hostname: "www.example.com" } },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
        hostname: {
          type: "string",
          minLength: 1,
          description: "The certificate's hostname, such as `www.example.com`.",
        },
      },
    }),
    output: {
      type: "object",
      properties: {
        acme_requested: {
          type: "boolean",
        },
        configured: {
          type: "boolean",
        },
        dns_provider: {
          type: "string",
        },
        hostname: {
          type: "string",
        },
        rate_limited_until: {
          type: "string",
        },
        status: {
          type: "string",
        },
      },
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/certificates/{hostname}",
    },
  },
  {
    name: "create-acme-certificate",
    meta: {
      summary: "Ask for a Let's Encrypt certificate for a hostname of an app.",
      description:
        "Adds the hostname to the app and requests a certificate for it. The certificate is issued once the hostname's DNS points at the app; `fly/certificate` shows what DNS records it needs.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app" },
          body: { hostname: "www.example.com" },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          hostname: {
            type: "string",
          },
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/certificates/acme",
    },
  },
  {
    name: "check-certificate",
    meta: {
      summary:
        "Check a hostname's DNS again and try to validate its certificate.",
      description:
        "Looks at the hostname's DNS now and, if it is right, validates and issues the certificate. It changes the certificate's status, so it is a write; `fly/certificate` only reads the last result.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", hostname: "www.example.com" } },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
        hostname: {
          type: "string",
          minLength: 1,
          description: "The certificate's hostname, such as `www.example.com`.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/certificates/{hostname}/check",
    },
  },
  {
    name: "delete-certificate",
    meta: {
      summary: "Remove a hostname and its certificates from an app.",
      description:
        "Removes the hostname from the app along with every certificate for it, ACME and custom. `fly/delete-acme-certificate` and `fly/delete-custom-certificate` remove only one kind.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", hostname: "www.example.com" } },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
        hostname: {
          type: "string",
          minLength: 1,
          description: "The certificate's hostname, such as `www.example.com`.",
        },
      },
    }),
    request: {
      method: "DELETE",
      path: "/apps/{app_name}/certificates/{hostname}",
    },
  },
  {
    name: "delete-acme-certificate",
    meta: {
      summary: "Remove a hostname's ACME certificate and keep the hostname.",
      description:
        "Removes the Let's Encrypt certificate and its request; a custom certificate for the hostname stays.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", hostname: "www.example.com" } },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
        hostname: {
          type: "string",
          minLength: 1,
          description: "The certificate's hostname, such as `www.example.com`.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "DELETE",
      path: "/apps/{app_name}/certificates/{hostname}/acme",
    },
  },
  {
    name: "delete-custom-certificate",
    meta: {
      summary: "Remove a hostname's custom certificate and keep the hostname.",
      description:
        "Removes the certificate that was uploaded for the hostname; an ACME certificate for it stays. Uploading one is not offered here, because it takes a private key.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", hostname: "www.example.com" } },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
        hostname: {
          type: "string",
          minLength: 1,
          description: "The certificate's hostname, such as `www.example.com`.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "DELETE",
      path: "/apps/{app_name}/certificates/{hostname}/custom",
    },
  },
  {
    name: "ip-assignments",
    meta: {
      summary: "The IP addresses assigned to an app.",
      description:
        "Each address with its type (v4, v6, shared v4, private v6 or egress), its region and service name where it has one, and when it was created.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app" } },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/ip_assignments",
    },
  },
  {
    name: "assign-ip",
    meta: {
      summary: "Assign a new IP address to an app.",
      description:
        "Allocates an address of the given `type` (`v4` and `shared_v4` are public, `private_v6` is a Flycast address inside the organization's network, `egress_v4`, `egress_v6` and `egress_pair` are for traffic that leaves). A dedicated `v4` is billed monthly; `shared_v4` and `v6` are free.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app" }, body: { type: "shared_v4" } },
      },
      {
        input: { path: { app_name: "my-app" }, body: { type: "v6" } },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          network: {
            type: "string",
          },
          org_slug: {
            type: "string",
          },
          region: {
            type: "string",
          },
          service_name: {
            type: "string",
          },
          type: {
            type: "string",
            enum: [
              "v4",
              "v6",
              "shared_v4",
              "private_v6",
              "egress_v4",
              "egress_v6",
              "egress_pair",
            ],
            description: "Type of IP address to allocate.",
          },
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/ip_assignments",
    },
  },
  {
    name: "release-ip",
    meta: {
      summary: "Release an IP address of an app.",
      description:
        "Takes the address away from the app and gives it back to Fly.io. A dedicated address cannot be got back once released.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", ip: "2a09:8280:1::a:b" } },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
        ip: {
          type: "string",
          minLength: 1,
          description:
            "The address to release, as `fly/ip-assignments` lists it.",
        },
      },
    }),
    request: {
      method: "DELETE",
      path: "/apps/{app_name}/ip_assignments/{ip}",
    },
  },
];
