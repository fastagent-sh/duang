import type { Generated } from "../openapi";

// Write operations defined in X's OpenAPI document (`api.x.com/2/openapi.json`) that
// `generate-openapi.ts` skipped because their `anyOf` or `minItems: 2` request schemas could not
// synthesize an automatic example (see `generated/skipped.ts`).

const DM_MESSAGE_BODY = {
  type: "object",
  anyOf: [{ required: ["text"] }, { required: ["attachments"] }],
  properties: {
    text: {
      type: "string",
      minLength: 1,
    },
    attachments: {
      type: "array",
      items: {
        type: "object",
        required: ["media_id"],
        properties: {
          media_id: {
            type: "string",
            pattern: "^[0-9]{1,19}$",
          },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
} as const;

export const additionalWrites: readonly Generated[] = [
  {
    name: "create-users-bookmark",
    method: "POST",
    path: "/2/users/{id}/bookmarks",
    summary: "Bookmark one or more posts.",
    description: "Bookmark one or more posts.",
    input: {
      type: "object",
      properties: {
        id: {
          type: "string",
          pattern: "^[0-9]{1,19}$",
        },
        body: {
          type: "object",
          anyOf: [{ required: ["tweet_id"] }, { required: ["tweet_ids"] }],
          properties: {
            folder_id: {
              type: "string",
              pattern: "^[0-9]{1,19}$",
            },
            tweet_id: {
              type: "string",
              pattern: "^[0-9]{1,19}$",
            },
            tweet_ids: {
              type: "array",
              minItems: 1,
              maxItems: 25,
              items: {
                type: "string",
                pattern: "^[0-9]{1,19}$",
              },
            },
          },
          additionalProperties: false,
        },
      },
      required: ["id", "body"],
      additionalProperties: false,
    },
    fields: {
      id: "path",
      body: "body",
    },
    effect: "write",
    example: {
      id: "2244994945",
      body: {
        tweet_id: "1346889436626259968",
      },
    },
    group: "Users",
  },
  {
    name: "create-direct-messages-by-participant-id",
    method: "POST",
    path: "/2/dm_conversations/with/{participant_id}/messages",
    summary: "Send a direct message to a user.",
    description: "Send a direct message to a user.",
    input: {
      type: "object",
      properties: {
        participant_id: {
          type: "string",
          pattern: "^[0-9]{1,19}$",
        },
        body: DM_MESSAGE_BODY,
      },
      required: ["participant_id", "body"],
      additionalProperties: false,
    },
    fields: {
      participant_id: "path",
      body: "body",
    },
    effect: "write",
    example: {
      participant_id: "2244994945",
      body: {
        text: "Hello",
      },
    },
    group: "Direct Messages",
  },
  {
    name: "create-direct-messages-by-conversation-id",
    method: "POST",
    path: "/2/dm_conversations/{dm_conversation_id}/messages",
    summary: "Send a direct message to a conversation.",
    description: "Send a direct message to a conversation.",
    input: {
      type: "object",
      properties: {
        dm_conversation_id: {
          type: "string",
          minLength: 1,
        },
        body: DM_MESSAGE_BODY,
      },
      required: ["dm_conversation_id", "body"],
      additionalProperties: false,
    },
    fields: {
      dm_conversation_id: "path",
      body: "body",
    },
    effect: "write",
    example: {
      dm_conversation_id: "123123123-456456456",
      body: {
        text: "Hello",
      },
    },
    group: "Direct Messages",
  },
  {
    name: "create-direct-messages-conversation",
    method: "POST",
    path: "/2/dm_conversations",
    summary: "Create a group direct message conversation.",
    description: "Create a group direct message conversation.",
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          required: ["conversation_type", "participant_ids", "message"],
          properties: {
            conversation_type: {
              type: "string",
              enum: ["Group"],
            },
            participant_ids: {
              type: "array",
              minItems: 2,
              maxItems: 49,
              items: {
                type: "string",
                pattern: "^[0-9]{1,19}$",
              },
            },
            message: DM_MESSAGE_BODY,
          },
          additionalProperties: false,
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    fields: {
      body: "body",
    },
    effect: "write",
    example: {
      body: {
        conversation_type: "Group",
        participant_ids: ["2244994945", "6253282"],
        message: {
          text: "Hello",
        },
      },
    },
    group: "Direct Messages",
  },
];
