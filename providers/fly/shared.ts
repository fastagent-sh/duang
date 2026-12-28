import {
  at,
  type JsonSchema,
  type PaginationDefinition,
} from "@duang-ai/engine/definition";

/** The next page is the one `next_cursor` points at, while the answer gives one. */
export const CURSOR_PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const cursor = at(response.body, "next_cursor");
    return cursor === undefined || cursor === null
      ? null
      : { query: { ...input.query, cursor } };
  },
};

/** What a Machine looks like in an answer. Only what Fly.io always gives is required. */
export const MACHINE = {
  type: "object",
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    state: { type: "string" },
    region: { type: "string" },
  },
  required: ["id", "state", "region"],
} as const;
export const MACHINE_LIST = { type: "array", items: MACHINE } as const;

/** A Machine's configuration as `create-machine` and `update-machine` take it. */
export const MACHINE_CONFIG: Exclude<JsonSchema, boolean> = {
  type: "object",
  description:
    "The Machine's configuration. Only the fields named here are described; Fly.io's reference (docs.fly.io/machines/api) has what each holds.",
  properties: {
    auto_destroy: {
      type: "boolean",
      description:
        "Optional boolean telling the Machine to destroy itself once it's complete (default false)",
    },
    cache_drive: {
      type: "object",
      description: "A cache drive attached to the Machine",
    },
    checks: {
      type: "object",
      description:
        "An optional object that defines one or more named top-level checks.",
    },
    containers: {
      type: "array",
      items: {
        type: "object",
      },
      description:
        "Containers are a list of containers that will run in the machine, each from its own image.",
    },
    dns: {
      type: "object",
      description: "DNS settings for the Machine",
    },
    env: {
      type: "object",
      description:
        "An object filled with key/value pairs to be set as environment variables",
    },
    files: {
      type: "array",
      items: {
        type: "object",
      },
      description:
        "Files to write into the Machine, from either a raw value or an app secret",
    },
    guest: {
      type: "object",
      description:
        "The resources (CPUs, memory, etc.) allocated to the Machine",
    },
    image: {
      type: "string",
      description:
        "The Docker image to run, such as `flyio/hellofly:latest` or `registry.fly.io/my-app:deployment-01`.",
    },
    init: {
      type: "object",
      description:
        "Arguments for init, Fly.io's footprint inside the Machine, which controls how your own code is run",
    },
    metadata: {
      type: "object",
      description: "Key/value pairs of Machine metadata.",
    },
    metrics: {
      type: "object",
      description:
        "An optional metrics endpoint for Prometheus on Fly.io to scrape",
    },
    mounts: {
      type: "array",
      items: {
        type: "object",
      },
      description: "Persistent volumes to mount in the Machine.",
    },
    processes: {
      type: "array",
      items: {
        type: "object",
      },
      description:
        "Multiple processes to run within this one Machine, all from the Machine's image.",
    },
    restart: {
      type: "object",
      description:
        "Whether and how the Machine is restarted after its main process exits",
    },
    rootfs: {
      type: "object",
      description:
        "The size of the Machine's root filesystem and whether it persists",
    },
    schedule: {
      type: "string",
      description:
        "Run the Machine at an interval: one of hourly, daily, weekly or monthly.",
    },
    services: {
      type: "array",
      items: {
        type: "object",
      },
      description: "Network services that Fly Proxy routes traffic to",
    },
    spot: {
      type: "object",
      description: "Spot pricing settings for the Machine",
    },
    standbys: {
      type: "array",
      items: {
        type: "string",
      },
      description: "Standbys enable a machine to be a standby for another.",
    },
    statics: {
      type: "array",
      items: {
        type: "object",
      },
      description: "Static files to serve under a URL prefix.",
    },
    stop_config: {
      type: "object",
      description:
        "How the Machine is shut down gracefully: the signal sent to it and how long to wait before a hard shutdown",
    },
  },
  required: ["image"],
};
