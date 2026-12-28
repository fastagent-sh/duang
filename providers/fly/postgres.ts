import type { OperationDefinition } from "@duang-ai/engine/definition";
import { parameters } from "../input";

export const postgresOperations: readonly OperationDefinition[] = [
  {
    name: "postgres-clusters",
    meta: {
      summary: "The Managed Postgres clusters of a Fly.io organization.",
      description:
        "Each cluster's id, name, region, plan and status. `include_deleted` adds clusters that were deleted. Managed Postgres is Fly.io's own database service, not a Postgres app on Machines.",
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
          description:
            "Fly Organization Slug, or 'personal' for the caller's personal organization",
        },
        include_deleted: {
          type: "boolean",
          description: "Include deleted clusters",
        },
      },
      required: ["org_slug"],
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/postgres",
    },
  },
  {
    name: "postgres-plans",
    meta: {
      summary:
        "The plans a Managed Postgres cluster can be created on, cheapest first.",
      description:
        "Each plan's slug (what `plan` takes in `fly/create-postgres-cluster` and `fly/fork-postgres-cluster`) with its CPU, memory and monthly price in USD.",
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
          description:
            "Fly Organization Slug, or 'personal' for the caller's personal organization",
        },
      },
      required: ["org_slug"],
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/postgres/plans",
    },
  },
  {
    name: "postgres-cluster",
    meta: {
      summary: "One Managed Postgres cluster: its status, plan and region.",
      description:
        "The cluster's `status`, which is `ready` once it can be used, with its plan, region, disk and version.",
    },
    examples: [
      {
        input: { path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" } },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/postgres/{postgres_cluster_id}",
    },
  },
  {
    name: "create-postgres-cluster",
    meta: {
      summary: "Create a Managed Postgres cluster.",
      description:
        "Creates a cluster of `plan` in `region` for the organization. It is made asynchronously: read `fly/postgres-cluster` until its `status` is `ready` before using it. A cluster is billed by its plan for as long as it exists.",
      notes: [
        "Passwords are not offered through duang, so a user's credentials are read and rotated with `fly mpg`, not here.",
      ],
    },
    examples: [
      {
        input: {
          body: {
            name: "my-db",
            org_slug: "personal",
            plan: "basic",
            region: "ord",
          },
        },
      },
    ],
    effect: "write",
    input: parameters({
      body: {
        type: "object",
        properties: {
          disk_size_gb: {
            type: "integer",
            description: "Disk size in gigabytes.",
          },
          name: {
            type: "string",
            description: "Name for the cluster.",
          },
          org_slug: {
            type: "string",
            description:
              'Slug of the organization that will own the cluster, or "personal" for the caller\'s personal organization.',
          },
          pg_major_version: {
            type: "string",
            enum: ["16", "17"],
            description: "Postgres major version.",
          },
          plan: {
            type: "string",
            enum: ["basic", "starter", "launch", "scale", "Performance"],
            description: "Plan slug selecting CPU, memory, and disk sizing.",
          },
          pool_mode: {
            type: "string",
            enum: ["session", "transaction"],
            description: "Connection pooler mode.",
          },
          postgis_enabled: {
            type: "boolean",
            description:
              "Enable PostGIS support, required to later enable PostGIS extensions.",
          },
          region: {
            type: "string",
            description: "Fly region code where the cluster's primary runs.",
          },
        },
        required: ["org_slug", "plan", "region"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/postgres",
    },
  },
  {
    name: "delete-postgres-cluster",
    meta: {
      summary: "Delete a Managed Postgres cluster, with its data.",
      description:
        "Marks the cluster for deletion; it is removed asynchronously. Its data goes with it, apart from the backups Fly.io keeps. It cannot be undone.",
    },
    examples: [
      {
        input: { path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" } },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
    }),
    request: {
      method: "DELETE",
      path: "/postgres/{postgres_cluster_id}",
    },
  },
  {
    name: "attach-postgres",
    meta: {
      summary: "Record that a Fly.io app uses a Postgres cluster.",
      description:
        "Records the attachment between the cluster and the app. It does not set `DATABASE_URL` or any secret on the app.",
    },
    examples: [
      {
        input: {
          path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" },
          body: { app_name: "my-app" },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          app_name: {
            type: "string",
            description: "Name of the Fly app to attach.",
          },
        },
        required: ["app_name"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/postgres/{postgres_cluster_id}/attachments",
    },
  },
  {
    name: "detach-postgres",
    meta: {
      summary: "Remove the record that a Fly.io app uses a Postgres cluster.",
      description:
        "Removes the attachment record; the app's secrets and the cluster are not touched.",
    },
    examples: [
      {
        input: {
          path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3", app_name: "my-app" },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
        app_name: {
          type: "string",
          minLength: 1,
          description: "The app's name, as `fly/apps` lists it.",
        },
      },
    }),
    request: {
      method: "DELETE",
      path: "/postgres/{postgres_cluster_id}/attachments/{app_name}",
    },
  },
  {
    name: "postgres-backups",
    meta: {
      summary: "The backups of a Postgres cluster.",
      description:
        "Each backup's `id`, which `fly/restore-postgres-cluster` takes as `backup_id`, with its type, status, size and when it ran.",
    },
    examples: [
      {
        input: { path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" } },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/postgres/{postgres_cluster_id}/backups",
    },
  },
  {
    name: "create-postgres-backup",
    meta: {
      summary: "Take a backup of a Postgres cluster now.",
      description:
        "Starts a backup of `type` `full`, `incr` (since the last backup) or `diff` (since the last full one). It runs asynchronously, and is refused if one is already running.",
    },
    examples: [
      {
        input: {
          path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" },
          body: { type: "full" },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["full", "incr", "diff"],
            description: "Backup type.",
          },
        },
        required: ["type"],
      },
    }),
    request: {
      method: "POST",
      path: "/postgres/{postgres_cluster_id}/backups",
    },
  },
  {
    name: "postgres-databases",
    meta: {
      summary: "The databases in a Postgres cluster.",
      description: "Each database's name.",
    },
    examples: [
      {
        input: { path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" } },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/postgres/{postgres_cluster_id}/databases",
    },
  },
  {
    name: "create-postgres-database",
    meta: {
      summary: "Create a database in a Postgres cluster.",
      description:
        "Creates an empty database. Its name starts and ends with a letter or digit and may contain hyphens and underscores.",
    },
    examples: [
      {
        input: {
          path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" },
          body: { name: "app_production" },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: "Name of the database to create.",
          },
        },
        required: ["name"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/postgres/{postgres_cluster_id}/databases",
    },
  },
  {
    name: "delete-postgres-database",
    meta: {
      summary: "Drop a database from a Postgres cluster, with its data.",
      description:
        "Drops the database along with the objects that depend on it. It cannot be undone, apart from restoring a backup into a new cluster.",
    },
    examples: [
      {
        input: {
          path: {
            postgres_cluster_id: "n1j0v8x4k2m9q7w3",
            database_name: "app_production",
          },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
        database_name: {
          type: "string",
          minLength: 1,
          description:
            "The database's name, as `fly/postgres-databases` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "DELETE",
      path: "/postgres/{postgres_cluster_id}/databases/{database_name}",
    },
  },
  {
    name: "postgres-extensions",
    meta: {
      summary: "The extensions a database can have, and which it has.",
      description:
        "Each extension available to the database, and whether it is installed.",
    },
    examples: [
      {
        input: {
          path: {
            postgres_cluster_id: "n1j0v8x4k2m9q7w3",
            database_name: "app_production",
          },
        },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
        database_name: {
          type: "string",
          minLength: 1,
          description:
            "The database's name, as `fly/postgres-databases` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/postgres/{postgres_cluster_id}/databases/{database_name}/extensions",
    },
  },
  {
    name: "enable-postgres-extension",
    meta: {
      summary: "Enable an extension in a database.",
      description:
        "Installs the extension into `schema` (the database's default if not given; `create_schema` creates it first). PostGIS extensions need a cluster that was created with `postgis_enabled`.",
    },
    examples: [
      {
        input: {
          path: {
            postgres_cluster_id: "n1j0v8x4k2m9q7w3",
            database_name: "app_production",
          },
          body: { name: "pg_trgm" },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
        database_name: {
          type: "string",
          minLength: 1,
          description:
            "The database's name, as `fly/postgres-databases` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          create_schema: {
            type: "boolean",
            description: "Create the schema first if it does not exist.",
          },
          name: {
            type: "string",
            description: "Extension to enable.",
          },
          schema: {
            type: "string",
            description: "Schema to install the extension into.",
          },
        },
        required: ["name"],
      },
    }),
    request: {
      method: "POST",
      path: "/postgres/{postgres_cluster_id}/databases/{database_name}/extensions",
    },
  },
  {
    name: "disable-postgres-extension",
    meta: {
      summary: "Disable an extension in a database.",
      description:
        "Removes the extension. With `force` the objects that depend on it are dropped too; without it, an extension that is used is refused.",
    },
    examples: [
      {
        input: {
          path: {
            postgres_cluster_id: "n1j0v8x4k2m9q7w3",
            database_name: "app_production",
            extension_name: "pg_trgm",
          },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
        database_name: {
          type: "string",
          minLength: 1,
          description:
            "The database's name, as `fly/postgres-databases` lists it.",
        },
        extension_name: {
          type: "string",
          minLength: 1,
          description:
            "The extension's name, as `fly/postgres-extensions` lists it.",
        },
      },
      query: {
        force: {
          type: "boolean",
          description: "Also drop objects that depend on the extension",
        },
      },
    }),
    request: {
      method: "DELETE",
      path: "/postgres/{postgres_cluster_id}/databases/{database_name}/extensions/{extension_name}",
    },
  },
  {
    name: "fork-postgres-cluster",
    meta: {
      summary: "Fork a Postgres cluster into a new one.",
      description:
        "Creates a new cluster from a ready one, with its settings and data, on its plan unless `plan` is given. The new cluster is made asynchronously, and is billed like any other.",
    },
    examples: [
      {
        input: {
          path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" },
          body: { name: "my-db-fork" },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: "Name for the forked cluster.",
          },
          plan: {
            type: "string",
            enum: ["basic", "starter", "launch", "scale", "Performance"],
            description:
              "Plan slug selecting CPU and memory sizing for the fork.",
          },
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/postgres/{postgres_cluster_id}/fork",
    },
  },
  {
    name: "restore-postgres-cluster",
    meta: {
      summary:
        "Restore a backup, or a point in time, into a new Postgres cluster.",
      description:
        "Creates a new cluster from the backup with label `backup_id`, or as the cluster was at `pitr_time` (RFC 3339 with an offset), which is within its recovery window. One of the two is given, not both. The source cluster is not touched.",
    },
    examples: [
      {
        input: {
          path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" },
          body: { pitr_time: "2026-11-01T12:00:00Z" },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          backup_id: {
            type: "string",
            description:
              "Backup label to restore from, as returned by the backups list.",
          },
          name: {
            type: "string",
            description: "Name for the restored cluster.",
          },
          pitr_time: {
            type: "string",
            description:
              "Point in time to restore to, as an RFC3339 timestamp with an explicit offset from UTC (e.g.",
          },
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/postgres/{postgres_cluster_id}/restore",
    },
  },
  {
    name: "postgres-active-queries",
    meta: {
      summary: "The queries running in a Postgres database now.",
      description:
        "Each active query with its full text, who runs it and for how long. The text can hold values from the application's data.",
    },
    examples: [
      {
        input: {
          path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" },
          query: { database: "app_production" },
        },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
      query: {
        database: {
          type: "string",
          description:
            "Database to inspect (must not be empty or whitespace-only)",
        },
      },
      required: ["database"],
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/postgres/{postgres_cluster_id}/queries/active",
    },
  },
  {
    name: "postgres-slow-queries",
    meta: {
      summary: "The 20 queries that took the most time in a Postgres cluster.",
      description:
        "From the cluster's latest metrics within `range` seconds, the queries with the most total execution time, apart from those in the `postgres` database. The text can hold values from the application's data.",
    },
    examples: [
      {
        input: { path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" } },
      },
      {
        input: {
          path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" },
          query: { range: 3600 },
        },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
      query: {
        range: {
          type: "integer",
          description: "Metrics lookback in seconds",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/postgres/{postgres_cluster_id}/queries/slow",
    },
  },
  {
    name: "postgres-users",
    meta: {
      summary: "The users of a Postgres cluster.",
      description:
        "Each user's name and role (`schema_admin`, `writer` or `reader`); never a password.",
    },
    examples: [
      {
        input: { path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" } },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/postgres/{postgres_cluster_id}/users",
    },
  },
  {
    name: "create-postgres-user",
    meta: {
      summary: "Create a user in a Postgres cluster.",
      description:
        "Creates a user with `role`, with a generated password that is not returned here. The name starts and ends with a lowercase letter or digit and may contain hyphens.",
    },
    examples: [
      {
        input: {
          path: { postgres_cluster_id: "n1j0v8x4k2m9q7w3" },
          body: { role: "reader", username: "reporting" },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          role: {
            type: "string",
            enum: ["schema_admin", "writer", "reader"],
            description: "Role to grant the user.",
          },
          username: {
            type: "string",
            description: "Name for the new user.",
          },
        },
        required: ["role", "username"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/postgres/{postgres_cluster_id}/users",
    },
  },
  {
    name: "delete-postgres-user",
    meta: {
      summary: "Delete a user of a Postgres cluster.",
      description:
        "Deletes the user. An application that connects as it stops being able to.",
    },
    examples: [
      {
        input: {
          path: {
            postgres_cluster_id: "n1j0v8x4k2m9q7w3",
            username: "reporting",
          },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
        username: {
          type: "string",
          minLength: 1,
          description:
            "The Postgres user's name, as `fly/postgres-users` lists it.",
        },
      },
    }),
    request: {
      method: "DELETE",
      path: "/postgres/{postgres_cluster_id}/users/{username}",
    },
  },
  {
    name: "update-postgres-user-role",
    meta: {
      summary: "Change a Postgres user's role.",
      description:
        "Gives the user `role`: `schema_admin`, `writer` or `reader`.",
    },
    examples: [
      {
        input: {
          path: {
            postgres_cluster_id: "n1j0v8x4k2m9q7w3",
            username: "reporting",
          },
          body: { role: "writer" },
        },
      },
    ],
    effect: "write",
    input: parameters({
      path: {
        postgres_cluster_id: {
          type: "string",
          minLength: 1,
          description: "The cluster's id, as `fly/postgres-clusters` lists it.",
        },
        username: {
          type: "string",
          minLength: 1,
          description:
            "The Postgres user's name, as `fly/postgres-users` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          role: {
            type: "string",
            enum: ["schema_admin", "writer", "reader"],
            description: "New role for the user.",
          },
        },
        required: ["role"],
      },
    }),
    request: {
      method: "PATCH",
      path: "/postgres/{postgres_cluster_id}/users/{username}",
    },
  },
];
