import type { OperationDefinition } from "@duang-ai/engine/definition";
import { parameters } from "../input";

export const platformOperations: readonly OperationDefinition[] = [
  {
    name: "regions",
    meta: {
      summary: "The Fly.io regions, and the one nearest the caller.",
      description:
        "Each region's `code` (what `region` takes elsewhere), name and geographic area, and whether it offers Managed Postgres or needs a paid plan. `nearest` is the region closest to the caller.",
    },
    examples: [
      {
        input: {},
      },
    ],
    effect: "read",
    input: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    output: {
      type: "object",
      properties: {
        nearest: {
          type: "string",
        },
      },
    },
    request: {
      method: "GET",
      path: "/platform/regions",
    },
  },
  {
    name: "placements",
    meta: {
      summary:
        "Where Fly.io would place Machines, and how many fit in each region.",
      description:
        "Simulates placing `count` Machines of size `compute` (default `performance-1x`) in `region` (a comma-separated list, default the nearest and then any), and says how many each region could take. With `count` 0 it gives the organization's limit for each region. Nothing is created.",
    },
    examples: [
      {
        input: { body: { count: 2, org_slug: "personal", region: "ord,iad" } },
      },
    ],
    effect: "read",
    input: parameters({
      body: {
        type: "object",
        properties: {
          compute: {
            type: "object",
            description: "Resource requirements for the Machine to simulate.",
          },
          count: {
            type: "integer",
            description: "Number of machines to simulate placement.",
          },
          org_slug: {
            type: "string",
          },
          region: {
            type: "string",
            description:
              "Region expression for placement as a comma-delimited set of regions or aliases.",
          },
          volume_name: {
            type: "string",
          },
          volume_size_bytes: {
            type: "integer",
          },
          weights: {
            type: "object",
            description:
              "Optional weights to override default placement preferences.",
          },
        },
        required: ["org_slug"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/platform/placements",
    },
  },
  {
    name: "current-token",
    meta: {
      summary:
        "What the connected token is: its organizations, apps and restrictions.",
      description:
        "For each macaroon in the token, the organizations and apps it covers, who it was made for and any restriction on Machines. It never returns the token itself. Use it to see why a call was refused.",
    },
    examples: [
      {
        input: {},
      },
    ],
    effect: "read",
    input: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/tokens/current",
    },
  },
];
