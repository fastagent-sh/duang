import type { OperationDefinition } from "@duang-ai/engine/definition";
import { parameters } from "../input";

export const secretOperations: readonly OperationDefinition[] = [
  {
    name: "secrets",
    meta: {
      summary: "The names of an app's secrets.",
      description:
        "Each secret's `name`, `digest` and when it was created and last changed; never its value. Setting a secret takes the value, which a call here would store, so it is done with `fly secrets set`.",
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
      query: {
        min_version: {
          type: "string",
          description: "Minimum secrets version to return.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/secrets",
    },
  },
  {
    name: "secret",
    meta: {
      summary: "One app secret's digest and dates, not its value.",
      description:
        "The secret's `digest`, which changes when its value does, and when it was created and last changed.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", secret_name: "DATABASE_URL" } },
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
        secret_name: {
          type: "string",
          minLength: 1,
          description: "The secret's name.",
        },
      },
      query: {
        min_version: {
          type: "string",
          description: "Minimum secrets version to return.",
        },
      },
    }),
    output: {
      type: "object",
      properties: {
        created_at: {
          type: "string",
        },
        digest: {
          type: "string",
        },
        name: {
          type: "string",
        },
        updated_at: {
          type: "string",
        },
        value: {
          type: "string",
        },
      },
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/secrets/{secret_name}",
    },
  },
  {
    name: "delete-secret",
    meta: {
      summary: "Delete an app secret.",
      description:
        "Deletes the secret. Running Machines keep seeing it until they are updated; create or update them with `min_secrets_version` set to the `version` returned for them to lose it.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", secret_name: "DATABASE_URL" } },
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
        secret_name: {
          type: "string",
          minLength: 1,
          description: "The secret's name.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "DELETE",
      path: "/apps/{app_name}/secrets/{secret_name}",
    },
  },
  {
    name: "secret-keys",
    meta: {
      summary:
        "The secret keys of an app: the keys it encrypts and signs with.",
      description:
        "Each key's `name`, `type`, public key and dates; never the key itself. `types` keeps only the types it names, comma-separated.",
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
      query: {
        min_version: {
          type: "string",
          description: "Minimum secrets version to return.",
        },
        types: {
          type: "string",
          description: "Comma-seperated list of secret keys to list",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/secretkeys",
    },
  },
  {
    name: "secret-key",
    meta: {
      summary: "One secret key of an app, without the key itself.",
      description: "The key's `type`, public key and dates.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", secret_name: "signing" } },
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
        secret_name: {
          type: "string",
          minLength: 1,
          description: "The secret's name.",
        },
      },
      query: {
        min_version: {
          type: "string",
          description: "Minimum secrets version to return.",
        },
      },
    }),
    output: {
      type: "object",
      properties: {
        created_at: {
          type: "string",
        },
        name: {
          type: "string",
        },
        type: {
          type: "string",
        },
        updated_at: {
          type: "string",
        },
      },
    },
    request: {
      method: "GET",
      path: "/apps/{app_name}/secretkeys/{secret_name}",
    },
  },
  {
    name: "delete-secret-key",
    meta: {
      summary: "Delete a secret key of an app.",
      description:
        "Deletes the key; what was encrypted with it cannot be decrypted afterwards.",
    },
    examples: [
      {
        input: { path: { app_name: "my-app", secret_name: "signing" } },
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
        secret_name: {
          type: "string",
          minLength: 1,
          description: "The secret's name.",
        },
      },
    }),
    output: {
      type: "object",
    },
    request: {
      method: "DELETE",
      path: "/apps/{app_name}/secretkeys/{secret_name}",
    },
  },
];
