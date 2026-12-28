import type { OperationDefinition } from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { CURSOR_PAGES } from "./shared";

export const volumeOperations: readonly OperationDefinition[] = [
  {
    name: "volumes",
    meta: {
      summary: "The volumes of a Fly.io app.",
      description:
        "Each volume's id, name, region, size, state and the Machine it is attached to. `summary` leaves out the block counts.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app" } },
      },
      {
        input: { path: { app_name: "my-app" }, query: { summary: true } },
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
        summary: {
          type: "boolean",
          description:
            "Only return summary info about volumes (omit blocks, block size, etc)",
        },
      },
    }),
    output: {
      type: "array",
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/volumes",
    },
  },
  {
    name: "volume",
    meta: {
      summary:
        "One volume of a Fly.io app: its size, use and the Machine it is attached to.",
      description:
        "The volume's state, region, `size_gb` and `bytes_used`, whether it is encrypted and backed up automatically, and the Machine it is attached to.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", volume_id: "vol_18l5wdx7zd1l3k6o" },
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
        volume_id: {
          type: "string",
          minLength: 1,
          description:
            "The volume's id, such as `vol_18l5wdx7zd1l3k6o`, as `fly/volumes` lists it.",
        },
      },
    }),
    output: {
      type: "object",
      properties: {
        attached_alloc_id: {
          type: "string",
        },
        attached_machine_id: {
          type: "string",
        },
        auto_backup_enabled: {
          type: "boolean",
        },
        block_size: {
          type: "integer",
        },
        blocks: {
          type: "integer",
        },
        blocks_avail: {
          type: "integer",
        },
        blocks_free: {
          type: "integer",
        },
        bytes_total: {
          type: "integer",
        },
        bytes_used: {
          type: "integer",
        },
        created_at: {
          type: "string",
        },
        encrypted: {
          type: "boolean",
        },
        fstype: {
          type: "string",
        },
        id: {
          type: "string",
        },
        name: {
          type: "string",
        },
        region: {
          type: "string",
        },
        size_gb: {
          type: "integer",
        },
        snapshot_retention: {
          type: "integer",
        },
        state: {
          type: "string",
        },
        zone: {
          type: "string",
        },
      },
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/volumes/{volume_id}",
    },
  },
  {
    name: "create-volume",
    meta: {
      summary: "Create a volume for a Fly.io app.",
      description:
        "Creates a volume of `size_gb` (1 by default) in `region`. It lives on one host, so a Machine in that region can mount it, one Machine at a time. `snapshot_id` restores it from a snapshot and `source_volume_id` forks another volume. A volume is billed by its size for as long as it exists.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app" },
          body: { name: "data", region: "ord", size_gb: 1 },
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
          auto_backup_enabled: {
            type: "boolean",
            description: "enable scheduled automatic snapshots.",
          },
          compute: {
            type: "object",
          },
          compute_image: {
            type: "string",
          },
          encrypted: {
            type: "boolean",
          },
          fstype: {
            type: "string",
          },
          name: {
            type: "string",
          },
          region: {
            type: "string",
          },
          require_unique_zone: {
            type: "boolean",
          },
          size_gb: {
            type: "integer",
          },
          snapshot_id: {
            type: "string",
            description: "restore from snapshot",
          },
          snapshot_retention: {
            type: "integer",
          },
          source_volume_id: {
            type: "string",
            description: "fork from remote volume",
          },
          unique_zone_app_wide: {
            type: "boolean",
          },
        },
        required: ["name", "region"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/volumes",
    },
  },
  {
    name: "update-volume",
    meta: {
      summary: "Change a volume's snapshot settings.",
      description:
        "Sets whether the volume is snapshotted every day (`auto_backup_enabled`) and how many days `snapshot_retention` keeps them.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", volume_id: "vol_18l5wdx7zd1l3k6o" },
          body: { snapshot_retention: 7 },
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
        volume_id: {
          type: "string",
          minLength: 1,
          description:
            "The volume's id, such as `vol_18l5wdx7zd1l3k6o`, as `fly/volumes` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          auto_backup_enabled: {
            type: "boolean",
          },
          snapshot_retention: {
            type: "integer",
          },
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "PUT",
      path: "/apps/{app_name}/volumes/{volume_id}",
    },
  },
  {
    name: "extend-volume",
    meta: {
      summary: "Make a volume larger.",
      description:
        "Sets the volume's size to `size_gb`, which must be more than it is. A volume cannot be shrunk. `needs_restart` in the answer says whether the Machine using it must be restarted to see the new size.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", volume_id: "vol_18l5wdx7zd1l3k6o" },
          body: { size_gb: 3 },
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
        volume_id: {
          type: "string",
          minLength: 1,
          description:
            "The volume's id, such as `vol_18l5wdx7zd1l3k6o`, as `fly/volumes` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          size_gb: {
            type: "integer",
          },
        },
        required: ["size_gb"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "PUT",
      path: "/apps/{app_name}/volumes/{volume_id}/extend",
    },
  },
  {
    name: "delete-volume",
    meta: {
      summary: "Destroy a volume, with its data.",
      description:
        "Destroys the volume and its data. It cannot be undone, apart from restoring one of its snapshots into a new volume.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", volume_id: "vol_18l5wdx7zd1l3k6o" },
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
        volume_id: {
          type: "string",
          minLength: 1,
          description:
            "The volume's id, such as `vol_18l5wdx7zd1l3k6o`, as `fly/volumes` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "DELETE",
      path: "/apps/{app_name}/volumes/{volume_id}",
    },
  },
  {
    name: "volume-snapshots",
    meta: {
      summary: "The snapshots of a volume.",
      description:
        "Each snapshot's id, size, status and when it was created and how long it is kept.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", volume_id: "vol_18l5wdx7zd1l3k6o" },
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
        volume_id: {
          type: "string",
          minLength: 1,
          description:
            "The volume's id, such as `vol_18l5wdx7zd1l3k6o`, as `fly/volumes` lists it.",
        },
      },
    }),
    output: {
      type: "array",
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/volumes/{volume_id}/snapshots",
    },
  },
  {
    name: "create-volume-snapshot",
    meta: {
      summary: "Take a snapshot of a volume now.",
      description:
        "Takes a snapshot outside the daily schedule. `fly/create-volume` with its id as `snapshot_id` restores one into a new volume.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", volume_id: "vol_18l5wdx7zd1l3k6o" },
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
        volume_id: {
          type: "string",
          minLength: 1,
          description:
            "The volume's id, such as `vol_18l5wdx7zd1l3k6o`, as `fly/volumes` lists it.",
        },
      },
    }),
    request: {
      method: "POST",
      path: "/apps/{app_name}/volumes/{volume_id}/snapshots",
    },
  },
  {
    name: "org-volumes",
    meta: {
      summary: "Every volume of an organization, across its apps.",
      description:
        "Each volume with its app, oldest update first. `updated_after` (RFC 3339) and `state`, `region` and `summary` narrow it. A page can be shorter than `limit`, even empty, with more to come: go on while `next_cursor` is given. A long list comes in pages: pass `limit`, and `cursor` from the previous page.",
    },
    examples: [
      {
        input: {
          path: { org_slug: "personal" },
          query: { summary: true, limit: 100 },
        },
      },
    ],
    effect: "read",
    input: parameters({
      path: {
        org_slug: {
          type: "string",
          minLength: 1,
          description:
            "The organization's slug, `personal` for the account's own.",
        },
      },
      query: {
        include_deleted: {
          type: "boolean",
          description: "Include deleted volumes",
        },
        region: {
          type: "string",
          description: "Region filter",
        },
        state: {
          type: "string",
          description: "Comma separated list of volume states to filter",
        },
        summary: {
          type: "boolean",
          description:
            "Only return summary info about volumes (omit blocks, block size, etc)",
        },
        updated_after: {
          type: "string",
          description: "Only return volumes updated after this time.",
        },
        cursor: {
          type: "string",
          description:
            "Pagination cursor from previous response (takes precedence over updated_after)",
        },
        limit: {
          type: "integer",
          description: "The number of volumes to fetch (max of 1000).",
        },
      },
    }),
    output: {
      type: "object",
      properties: {
        last_updated_at: {
          type: "string",
        },
        last_volume_id: {
          type: "string",
        },
        next_cursor: {
          type: "string",
        },
      },
    },
    pagination: CURSOR_PAGES,
    request: {
      method: "GET",
      path: "/orgs/{org_slug}/volumes",
    },
  },
];
