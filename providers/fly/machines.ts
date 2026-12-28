import type { OperationDefinition } from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { CURSOR_PAGES, MACHINE, MACHINE_CONFIG, MACHINE_LIST } from "./shared";

export const machineOperations: readonly OperationDefinition[] = [
  {
    name: "machines",
    meta: {
      summary: "The Machines of a Fly.io app, and what state each is in.",
      description:
        "Each Machine's `id`, `state` (such as `started`, `stopped` or `suspended`), `region`, image and recent `events`. `region` and `state` narrow it, `include_deleted` adds Machines that were destroyed, and `summary` leaves out each one's configuration, checks and events.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app" } },
      },
      {
        input: { path: { app_name: "my-app" }, query: { region: "ord" } },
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
        include_deleted: {
          type: "boolean",
          description: "Include deleted machines",
        },
        include_leases: {
          type: "boolean",
          description: "Include machine leases",
        },
        region: {
          type: "string",
          description: "Region filter",
        },
        state: {
          type: "string",
          description:
            "comma separated list of states to filter (created, started, stopped, suspended)",
        },
        summary: {
          type: "boolean",
          description:
            "Only return summary info about machines (omit config, checks, events, host_status, nonce, etc.)",
        },
      },
    }),
    output: MACHINE_LIST,
    request: {
      method: "GET",
      path: "/apps/{app_name}/machines",
    },
  },
  {
    name: "machine",
    meta: {
      summary:
        "One Machine of a Fly.io app: its state, configuration and events.",
      description:
        "The Machine's `state`, `region`, the image it runs, its whole `config` (guest size, services, checks, environment) and its recent `events`. `version` reads an earlier version of its configuration.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "a5c5de9ce64ca12" } },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      query: {
        version: {
          type: "string",
          description:
            "26-character Machine version ID; returns that version of the Machine instead of the current one",
        },
        include_leases: {
          type: "boolean",
          description: "Include machine lease",
        },
      },
    }),
    output: MACHINE,
    request: {
      method: "GET",
      path: "/apps/{app_name}/machines/{machine_id}",
    },
  },
  {
    name: "create-machine",
    meta: {
      summary: "Create a Machine in a Fly.io app, and start it.",
      description:
        "Creates a Machine from `config`, whose `image` is required, and starts it unless `skip_launch` is set. `region` is a region code; without it Fly.io picks one near the caller. The Machine can fail to be placed (no capacity in the region, or a volume that cannot be attached): the call then fails and nothing was created.",
      notes: [
        "A running Machine is billed for as long as it runs. `fly/stop-machine` or `fly/destroy-machine` ends that.",
      ],
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app" },
          body: {
            config: {
              image: "flyio/hellofly:latest",
              guest: {
                cpu_kind: "shared",
                cpus: 1,
                memory_mb: 256,
              },
            },
            region: "ord",
          },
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
          config: MACHINE_CONFIG,
          lease_ttl: {
            type: "integer",
          },
          min_secrets_version: {
            type: "integer",
            description:
              "The minimum version of the app's secrets the Machine must run with.",
          },
          name: {
            type: "string",
            description: "Unique name for this Machine.",
          },
          region: {
            type: "string",
            description: "The target region.",
          },
          skip_launch: {
            type: "boolean",
          },
          skip_secrets: {
            type: "boolean",
          },
          skip_service_registration: {
            type: "boolean",
          },
        },
        required: ["config"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines",
    },
  },
  {
    name: "update-machine",
    meta: {
      summary: "Replace a Machine's configuration, and restart it with it.",
      description:
        "Gives the Machine the whole of `config`, not a patch: what is left out is dropped, so read `fly/machine` and send it back changed. The Machine is restarted to run it. `current_version` is the Machine's `version`; with it, the update is refused if the Machine changed meanwhile.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          body: {
            config: {
              image: "flyio/hellofly:latest",
              env: {
                LOG_LEVEL: "debug",
              },
            },
          },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          config: MACHINE_CONFIG,
          current_version: {
            type: "string",
            description:
              "CurrentVersion is an optional optimistic-concurrency guard: the Machine's `version`, as returned by create, get or a previous update.",
          },
          lease_ttl: {
            type: "integer",
          },
          min_secrets_version: {
            type: "integer",
            description:
              "The minimum version of the app's secrets the Machine must run with.",
          },
          name: {
            type: "string",
            description: "Unique name for this Machine.",
          },
          region: {
            type: "string",
            description: "The target region.",
          },
          skip_launch: {
            type: "boolean",
          },
          skip_secrets: {
            type: "boolean",
          },
          skip_service_registration: {
            type: "boolean",
          },
        },
        required: ["config"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines/{machine_id}",
    },
  },
  {
    name: "destroy-machine",
    meta: {
      summary: "Destroy a Machine.",
      description:
        "Destroys a Machine that is stopped, suspended, failed, pending or archived. A Machine in another state is refused unless `force` is set, which kills it first. It cannot be undone; a volume the Machine mounted stays.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
      },
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          query: { force: true },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      query: {
        force: {
          type: "boolean",
          description:
            "Kill the Machine first if it's not stopped, suspended, failed, pending or archived",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "DELETE",
      path: "/apps/{app_name}/machines/{machine_id}",
    },
  },
  {
    name: "start-machine",
    meta: {
      summary: "Start a stopped or suspended Machine.",
      description:
        "Starts the Machine, which may be moved to another host to be started; the answer says whether it was and what state it was in. `fly/wait-machine` waits until it is `started`.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines/{machine_id}/start",
    },
  },
  {
    name: "stop-machine",
    meta: {
      summary: "Stop a running Machine.",
      description:
        "Sends the Machine's main process `signal` (`SIGTERM` by default) and, if it has not exited after `timeout` (a duration such as `30s`), kills it. A stopped Machine is not billed for compute, and `fly/start-machine` starts it again.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
      },
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          body: { signal: "SIGINT", timeout: "30s" },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          signal: {
            type: "string",
            enum: [
              "SIGHUP",
              "SIGINT",
              "SIGQUIT",
              "SIGKILL",
              "SIGUSR1",
              "SIGUSR2",
              "SIGTERM",
            ],
          },
          timeout: {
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
      path: "/apps/{app_name}/machines/{machine_id}/stop",
    },
  },
  {
    name: "restart-machine",
    meta: {
      summary: "Restart a Machine.",
      description:
        "Stops the Machine with `signal` (default `SIGTERM`), waits up to `timeout` for it to exit, and starts it again. `timeout` is a number of seconds or a duration such as `10s`.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
      },
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          query: { timeout: "10s" },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      query: {
        timeout: {
          type: "string",
          description:
            "Restart timeout as a Go duration string or number of seconds",
        },
        signal: {
          type: "string",
          enum: [
            "SIGHUP",
            "SIGINT",
            "SIGQUIT",
            "SIGKILL",
            "SIGUSR1",
            "SIGUSR2",
            "SIGTERM",
          ],
          description: "Unix signal name",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines/{machine_id}/restart",
    },
  },
  {
    name: "suspend-machine",
    meta: {
      summary: "Suspend a Machine, keeping its memory.",
      description:
        "Takes a snapshot of the running Machine, memory included, and stops it; `fly/start-machine` resumes it where it was. Only a Machine whose configuration allows it can be suspended.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines/{machine_id}/suspend",
    },
  },
  {
    name: "signal-machine",
    meta: {
      summary: "Send a Unix signal to a Machine's main process.",
      description:
        "Sends `signal` to the process, which decides what to do with it. `SIGKILL` and `SIGTERM` end it, and the Machine's restart policy then decides whether it comes back.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          body: { signal: "SIGUSR1" },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          signal: {
            type: "string",
            enum: [
              "SIGABRT",
              "SIGALRM",
              "SIGFPE",
              "SIGHUP",
              "SIGILL",
              "SIGINT",
              "SIGKILL",
              "SIGPIPE",
              "SIGQUIT",
              "SIGSEGV",
              "SIGTERM",
              "SIGTRAP",
              "SIGUSR1",
              "SIGUSR2",
            ],
          },
        },
        required: ["signal"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines/{machine_id}/signal",
    },
  },
  {
    name: "cordon-machine",
    meta: {
      summary: "Cordon a Machine: Fly's proxy stops sending it traffic.",
      description:
        "Disables the Machine's services while it keeps running, as a blue/green deploy does while the new Machines start. `fly/uncordon-machine` turns them back on.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines/{machine_id}/cordon",
    },
  },
  {
    name: "uncordon-machine",
    meta: {
      summary: "Uncordon a Machine: Fly's proxy sends it traffic again.",
      description:
        "Enables the services of a Machine that `fly/cordon-machine` disabled.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines/{machine_id}/uncordon",
    },
  },
  {
    name: "wait-machine",
    meta: {
      summary: "Wait for a Machine to reach a state.",
      description:
        "Returns when the Machine is in `state` (`started`, `stopped`, `suspended`, `destroyed`, `failed` or `settled`), or after `timeout` seconds without it. Start a Machine with `fly/start-machine`, then wait for `started`.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          query: { timeout: 20, state: "started" },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      query: {
        version: {
          type: "string",
          description:
            "The Machine's version to wait for, as `fly/update-machine` returns it.",
        },
        from_event_id: {
          type: "string",
          description:
            "Wait for a state after this event, from `fly/machine-events`.",
        },
        timeout: {
          type: "integer",
          minimum: 1,
          maximum: 25,
          description:
            "Seconds to wait, at most 25, because a call ends after 30. Fly.io waits 60 when it is not given, which is why it is required here.",
        },
        state: {
          type: "string",
          enum: [
            "started",
            "stopped",
            "suspended",
            "destroyed",
            "failed",
            "settled",
          ],
          description: "The state to wait for.",
        },
      },
      required: ["timeout"],
    }),
    output: {
      type: "object",
      properties: {
        event_id: {
          type: "string",
        },
        ok: {
          type: "boolean",
        },
        state: {
          type: "string",
        },
        version: {
          type: "string",
        },
      },
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/machines/{machine_id}/wait",
    },
  },
  {
    name: "machine-events",
    meta: {
      summary:
        "The recent events of a Machine: launches, starts, exits and so on.",
      description:
        "Each event's `type`, `status`, `source` and `timestamp` (milliseconds), and the request that caused it. `limit` is at most 50 and defaults to 20.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
      },
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          query: { limit: 5 },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      query: {
        limit: {
          type: "integer",
          description: "The number of events to fetch (max of 50).",
        },
      },
    }),
    output: {
      type: "array",
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/machines/{machine_id}/events",
    },
  },
  {
    name: "machine-versions",
    meta: {
      summary: "The versions of a Machine's configuration.",
      description:
        "Each version's id and the configuration the user gave for it, so a change can be compared with the one before.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
    }),
    output: {
      type: "array",
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/machines/{machine_id}/versions",
    },
  },
  {
    name: "machine-processes",
    meta: {
      summary: "The processes running in a Machine.",
      description:
        "Each process's pid, command, CPU and memory use, and listening sockets. `sort_by` and `order` sort them.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      query: {
        sort_by: {
          type: "string",
          description: "Sort by",
        },
        order: {
          type: "string",
          description: "Order",
        },
      },
    }),
    output: {
      type: "array",
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/machines/{machine_id}/ps",
    },
  },
  {
    name: "exec-machine",
    meta: {
      summary: "Run a command in a started Machine, and return its output.",
      description:
        "Runs `command` in the Machine and returns its exit code, `stdout` and `stderr` once it ends. The Machine must be started. It runs with the Machine's own privileges and can change anything in it, so it is a write.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          body: { command: ["ls", "-l", "/"] },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          command: {
            type: "array",
            items: {
              type: "string",
            },
            minItems: 1,
            description:
              'The command and its arguments, as `["ls", "-l"]`. There is no shell: use `["sh", "-c", "…"]` for one.',
          },
          container: {
            type: "string",
          },
          machine: {
            type: "boolean",
            description:
              "Machine runs the command in the machine's own namespace instead of in a container.",
          },
          stdin: {
            type: "string",
          },
          timeout: {
            type: "integer",
            minimum: 1,
            maximum: 25,
            description:
              "Seconds the command may run, at most 25: a call ends after 30.",
          },
        },
        required: ["command"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines/{machine_id}/exec",
    },
  },
  {
    name: "machine-lease",
    meta: {
      summary: "The lease held on a Machine, if any.",
      description:
        "A lease is a lock on changing the Machine: while one is held, a change needs its `nonce`. The answer says who holds it, why and until when; a Machine without one has none.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
    }),
    output: {
      type: "object",
      properties: {
        description: {
          type: "string",
        },
        expires_at: {
          type: "integer",
        },
        nonce: {
          type: "string",
        },
        owner: {
          type: "string",
        },
        version: {
          type: "string",
        },
      },
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/machines/{machine_id}/lease",
    },
  },
  {
    name: "create-machine-lease",
    meta: {
      summary: "Lock a Machine against changes, for a while.",
      description:
        "Takes a lease for `ttl` seconds (`description` says why). The answer's `fly-machine-lease-nonce` is what any change to the Machine needs until the lease ends or is released.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          body: { description: "maintenance", ttl: 60 },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      headers: {
        "fly-machine-lease-nonce": {
          type: "string",
          minLength: 1,
          description:
            "The nonce of a lease already held, to refresh its `ttl`. Without it a new lease is made.",
        },
      },
      body: {
        type: "object",
        properties: {
          description: {
            type: "string",
          },
          ttl: {
            type: "integer",
            description: "seconds lease will be valid",
          },
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines/{machine_id}/lease",
    },
  },
  {
    name: "release-machine-lease",
    meta: {
      summary: "Release the lease on a Machine.",
      description:
        "Ends the lease that has `fly-machine-lease-nonce`, so the Machine can be changed without it.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          headers: {
            "fly-machine-lease-nonce": "1c2a3b4d5e6f7a8b9c0d1e2f3a4b5c6d",
          },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      headers: {
        "fly-machine-lease-nonce": {
          type: "string",
          minLength: 1,
          description:
            "The nonce of the lease, from `fly/create-machine-lease`.",
        },
      },
      required: ["fly-machine-lease-nonce"],
    }),
    request: {
      method: "DELETE",
      path: "/apps/{app_name}/machines/{machine_id}/lease",
    },
  },
  {
    name: "machine-memory",
    meta: {
      summary: "A Machine's memory limit and what is available above it.",
      description:
        "`limit_mb` is the memory the Machine can use now, and `available_mb` what is left of its size to give it.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
    }),
    output: {
      type: "object",
      properties: {
        available_mb: {
          type: "integer",
        },
        limit_mb: {
          type: "integer",
        },
      },
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/machines/{machine_id}/memory",
    },
  },
  {
    name: "set-machine-memory",
    meta: {
      summary: "Set the memory limit of a running Machine.",
      description:
        "Moves the Machine's balloon so it can use `limit_mb` megabytes, without a restart. It cannot be more than the Machine's size.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          body: { limit_mb: 512 },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          limit_mb: {
            type: "integer",
          },
        },
        required: ["limit_mb"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "PUT",
      path: "/apps/{app_name}/machines/{machine_id}/memory",
    },
  },
  {
    name: "reclaim-machine-memory",
    meta: {
      summary: "Ask a Machine to give back memory.",
      description:
        "Inflates the Machine's balloon to take back up to `amount_mb` megabytes it is not using; `actual_mb` is what was reclaimed.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          body: { amount_mb: 128 },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          amount_mb: {
            type: "integer",
          },
        },
        required: ["amount_mb"],
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines/{machine_id}/memory/reclaim",
    },
  },
  {
    name: "machine-metadata",
    meta: {
      summary: "A Machine's metadata: the key-value pairs set on it.",
      description:
        "Every key and value. Fly.io uses some keys itself, such as `fly_platform_version` and `fly_process_group`.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", machine_id: "148ed599e12e08" } },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/machines/{machine_id}/metadata",
    },
  },
  {
    name: "update-machine-metadata",
    meta: {
      summary: "Set or remove several metadata keys of a Machine.",
      description:
        "Changes the keys in `metadata` and leaves the others. With `machine_version`, the change is refused if the Machine has a newer version.",
    },
    examples: [
      {
        input: {
          path: { app_name: "my-app", machine_id: "148ed599e12e08" },
          body: {
            metadata: {
              team: "billing",
              "old-key": null,
            },
          },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
      },
      body: {
        type: "object",
        properties: {
          machine_version: {
            type: "string",
          },
          metadata: {
            type: "object",
            additionalProperties: {
              type: ["string", "null"],
            },
            description:
              "The keys to set, as strings. A key given as `null` or an empty string is removed; keys that are not given stay.",
          },
          updated_at: {
            type: "string",
          },
        },
        required: ["metadata"],
      },
    }),
    request: {
      method: "PATCH",
      path: "/apps/{app_name}/machines/{machine_id}/metadata",
    },
  },
  {
    name: "machine-metadata-value",
    meta: {
      summary: "The value of one metadata key of a Machine.",
      description: "A key the Machine does not have is refused.",
    },
    examples: [
      {
        input: {
          path: {
            app_name: "my-app",
            machine_id: "148ed599e12e08",
            key: "team",
          },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
        key: {
          type: "string",
          minLength: 1,
          description: "The metadata key.",
        },
      },
    }),
    output: {
      type: "object",
      properties: {
        value: {
          type: "string",
        },
      },
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/machines/{machine_id}/metadata/{key}",
    },
  },
  {
    name: "set-machine-metadata-value",
    meta: {
      summary: "Set one metadata key of a Machine.",
      description:
        "Sets the key to `value`, adding it if the Machine did not have it.",
    },
    examples: [
      {
        input: {
          path: {
            app_name: "my-app",
            machine_id: "148ed599e12e08",
            key: "team",
          },
          body: { value: "billing" },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
        key: {
          type: "string",
          minLength: 1,
          description: "The metadata key.",
        },
      },
      body: {
        type: "object",
        properties: {
          updated_at: {
            type: "string",
          },
          value: {
            type: "string",
          },
        },
        required: ["value"],
      },
    }),
    request: {
      method: "POST",
      path: "/apps/{app_name}/machines/{machine_id}/metadata/{key}",
    },
  },
  {
    name: "delete-machine-metadata-value",
    meta: {
      summary: "Remove one metadata key of a Machine.",
      description: "Removes the key and its value.",
    },
    examples: [
      {
        input: {
          path: {
            app_name: "my-app",
            machine_id: "148ed599e12e08",
            key: "team",
          },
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
        machine_id: {
          type: "string",
          minLength: 1,
          description: "The Machine's id, as `fly/machines` lists it.",
        },
        key: {
          type: "string",
          minLength: 1,
          description: "The metadata key.",
        },
      },
    }),
    request: {
      method: "DELETE",
      path: "/apps/{app_name}/machines/{machine_id}/metadata/{key}",
    },
  },
  {
    name: "org-machines",
    meta: {
      summary: "Every Machine of an organization, across its apps.",
      description:
        "Each Machine with its app, oldest update first. `updated_after` (RFC 3339) and `state`, `region` and `summary` narrow it. A page can be shorter than `limit`, even empty, with more to come: go on while `next_cursor` is given. A long list comes in pages: pass `limit`, and `cursor` from the previous page.",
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
          description: "Include deleted machines",
        },
        region: {
          type: "string",
          description: "Region filter",
        },
        state: {
          type: "string",
          description:
            "Comma separated list of states to filter (created, started, stopped, suspended)",
        },
        summary: {
          type: "boolean",
          description: "Omit config from responses",
        },
        updated_after: {
          type: "string",
          description: "Only return machines updated after this time.",
        },
        cursor: {
          type: "string",
          description:
            "Pagination cursor from previous response (takes precedence over updated_after).",
        },
        limit: {
          type: "integer",
          description: "The number of machines to fetch (max of 1000).",
        },
      },
    }),
    output: {
      type: "object",
      properties: {
        last_machine_id: {
          type: "string",
        },
        last_updated_at: {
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
      path: "/orgs/{org_slug}/machines",
    },
  },
];
