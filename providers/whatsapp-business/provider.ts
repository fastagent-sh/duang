import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// WhatsApp Business Cloud API (Meta Graph API v23.0): a team's WhatsApp Business Account (WABA)
// connected via a scoped Meta System User access token (`Authorization: Bearer {accessToken}`).
// Covers sending messages (text, templates, media, interactive) and read receipts, listing and
// creating message templates, inspecting phone numbers and business profiles, and fetching media
// download metadata. Excludes phone deregistration, 2FA PIN changes, template deletion, and Meta
// System User token management endpoints.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  const code = at(response.body, "error", "code");
  if (response.status === 401 || code === 190) return "credential_refused";
  if (
    response.status === 429 ||
    code === 4 ||
    code === 17 ||
    code === 80007 ||
    code === 130429 ||
    code === 131048
  ) {
    return "rate_limited";
  }
  if (response.status === 403 || code === 10 || code === 200) {
    return "provider_rejected";
  }
  return undefined;
};

const GRAPH_PAGINATION: PaginationDefinition = {
  next: ({ input, response }) => {
    const nextUrl = at(response.body, "paging", "next");
    const after = at(response.body, "paging", "cursors", "after");
    if (
      typeof nextUrl !== "string" ||
      nextUrl === "" ||
      typeof after !== "string" ||
      after === ""
    ) {
      return null;
    }
    return {
      query: { ...input.query, after },
    };
  },
};

const PHONE_PATH = {
  type: "object",
  required: ["phone_number_id"],
  properties: {
    phone_number_id: {
      type: "string",
      pattern: "^\\d+$",
      description: "WhatsApp Business phone number ID from Meta App Dashboard.",
    },
  },
  additionalProperties: false,
} as const;

const WABA_PATH = {
  type: "object",
  required: ["waba_id"],
  properties: {
    waba_id: {
      type: "string",
      pattern: "^\\d+$",
      description: "WhatsApp Business Account (WABA) numeric ID.",
    },
  },
  additionalProperties: false,
} as const;

const operations: readonly OperationDefinition[] = [
  // ── Messages ──────────────────────────────────────────────────────────
  {
    name: "send-message",
    meta: {
      group: "Messages",
      summary:
        "Send a WhatsApp text, template, media, or interactive message, or mark an incoming message read.",
      description:
        'Calls the WhatsApp Cloud API messages endpoint for `phone_number_id`. Supply `messaging_product: "whatsapp"`, `to` (E.164 digits without `+`), and `type` (`text`, `template`, `image`, `document`, `interactive`, `reaction`) to send a message, or `{ messaging_product: "whatsapp", status: "read", message_id }` to send a read receipt.',
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: PHONE_PATH,
        body: {
          type: "object",
          required: ["messaging_product"],
          properties: {
            messaging_product: { type: "string", enum: ["whatsapp"] },
            recipient_type: { type: "string", enum: ["individual"] },
            to: { type: "string", pattern: "^\\d{7,15}$" },
            type: {
              type: "string",
              enum: [
                "text",
                "template",
                "image",
                "document",
                "audio",
                "video",
                "interactive",
                "location",
                "reaction",
              ],
            },
            text: {
              type: "object",
              properties: {
                body: { type: "string", minLength: 1 },
                preview_url: { type: "boolean" },
              },
            },
            template: { type: "object" },
            image: { type: "object" },
            document: { type: "object" },
            interactive: { type: "object" },
            context: {
              type: "object",
              properties: { message_id: { type: "string" } },
            },
            status: { type: "string", enum: ["read"] },
            message_id: { type: "string" },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/{phone_number_id}/messages" },
    examples: [
      {
        input: {
          path: { phone_number_id: "106540352242922" },
          body: {
            messaging_product: "whatsapp",
            to: "15551234567",
            type: "template",
            template: {
              name: "hello_world",
              language: { code: "en_US" },
            },
          },
        },
      },
    ],
  },

  // ── Templates ─────────────────────────────────────────────────────────
  {
    name: "list-message-templates",
    meta: {
      group: "Templates",
      summary:
        "List approved, pending, and rejected WhatsApp message templates.",
      description:
        "Returns message templates for `waba_id`, optionally filtered by `name`, `status`, `category`, or `language`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: WABA_PATH,
        query: {
          type: "object",
          properties: {
            name: { type: "string" },
            status: {
              type: "string",
              enum: ["APPROVED", "PENDING", "REJECTED", "PAUSED", "DISABLED"],
            },
            category: {
              type: "string",
              enum: ["AUTHENTICATION", "MARKETING", "UTILITY"],
            },
            language: { type: "string" },
            fields: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 100 },
            after: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{waba_id}/message_templates" },
    pagination: GRAPH_PAGINATION,
    examples: [
      {
        input: {
          path: { waba_id: "102290129340398" },
          query: { status: "APPROVED", limit: 25 },
        },
      },
    ],
  },
  {
    name: "create-message-template",
    meta: {
      group: "Templates",
      summary: "Submit a new WhatsApp message template for Meta review.",
      description:
        "Creates a template (`name`, `language`, `category`, `components`) under `waba_id`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: WABA_PATH,
        body: {
          type: "object",
          required: ["name", "language", "category", "components"],
          properties: {
            name: { type: "string", pattern: "^[a-z0-9_]+$" },
            language: { type: "string", minLength: 2 },
            category: {
              type: "string",
              enum: ["AUTHENTICATION", "MARKETING", "UTILITY"],
            },
            components: { type: "array", items: { type: "object" } },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/{waba_id}/message_templates" },
    examples: [
      {
        input: {
          path: { waba_id: "102290129340398" },
          body: {
            name: "order_shipped_update",
            language: "en_US",
            category: "UTILITY",
            components: [
              {
                type: "BODY",
                text: "Your order {{1}} has shipped and is on its way.",
              },
            ],
          },
        },
      },
    ],
  },

  // ── Phone Numbers, Profile & Media ────────────────────────────────────
  {
    name: "list-phone-numbers",
    meta: {
      group: "Phone Numbers & Profile",
      summary:
        "List phone numbers registered under a WhatsApp Business Account.",
      description:
        "Returns display phone numbers, verified names, quality ratings, and messaging throughput tiers for `waba_id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: WABA_PATH,
        query: {
          type: "object",
          properties: {
            fields: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 100 },
            after: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{waba_id}/phone_numbers" },
    pagination: GRAPH_PAGINATION,
    examples: [{ input: { path: { waba_id: "102290129340398" } } }],
  },
  {
    name: "get-business-profile",
    meta: {
      group: "Phone Numbers & Profile",
      summary: "Read the public WhatsApp Business profile for a phone number.",
      description:
        "Fetches `about`, `address`, `description`, `email`, `websites`, `vertical`, and `profile_picture_url` for `phone_number_id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: PHONE_PATH,
        query: {
          type: "object",
          properties: { fields: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/{phone_number_id}/whatsapp_business_profile",
    },
    examples: [
      {
        input: {
          path: { phone_number_id: "106540352242922" },
          query: {
            fields: "about,address,description,email,websites,vertical",
          },
        },
      },
    ],
  },
  {
    name: "update-business-profile",
    meta: {
      group: "Phone Numbers & Profile",
      summary:
        "Update the public WhatsApp Business profile for a phone number.",
      description:
        "Updates `about`, `description`, `email`, `address`, `vertical`, or `websites` on `phone_number_id`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: PHONE_PATH,
        body: {
          type: "object",
          required: ["messaging_product"],
          properties: {
            messaging_product: { type: "string", enum: ["whatsapp"] },
            about: { type: "string" },
            address: { type: "string" },
            description: { type: "string" },
            email: { type: "string" },
            vertical: { type: "string" },
            websites: { type: "array", items: { type: "string" } },
          },
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/{phone_number_id}/whatsapp_business_profile",
    },
    examples: [
      {
        input: {
          path: { phone_number_id: "106540352242922" },
          body: {
            messaging_product: "whatsapp",
            about: "24/7 order and customer support",
          },
        },
      },
    ],
  },
  {
    name: "get-object",
    meta: {
      group: "Phone Numbers & Profile",
      summary:
        "Inspect one WhatsApp Business Account, phone number, message template, or media object by ID.",
      description:
        "Reads Graph metadata for a WABA ID, phone number ID, template ID, or media ID (which returns the temporary media download `url`, `mime_type`, `sha256`, and `file_size`).",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["object_id"],
          properties: { object_id: { type: "string", pattern: "^\\d+$" } },
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: { fields: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{object_id}" },
    examples: [
      {
        input: {
          path: { object_id: "106540352242922" },
          query: {
            fields: "display_phone_number,verified_name,quality_rating",
          },
        },
      },
    ],
  },
];

export const whatsappBusiness: ProviderDefinition = {
  name: "whatsapp-business",
  meta: {
    title: "WhatsApp Business",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's WhatsApp Business Cloud API: send template and customer messages, manage templates, inspect phone numbers, profiles and media.",
    homepage: "https://business.whatsapp.com/products/business-platform",
    documentation: "https://developers.facebook.com/docs/whatsapp/cloud-api",
    ask: [
      {
        say: "Send an approved WhatsApp shipping update template to customer 15551234567.",
        operation: "send-message",
      },
      {
        say: "List all approved WhatsApp message templates on our business account.",
        operation: "list-message-templates",
      },
      {
        say: "Check the quality rating and verified name of our WhatsApp Business phone numbers.",
        operation: "list-phone-numbers",
      },
    ],
    limits: [
      "Sending a WhatsApp message delivers immediately to the recipient and may incur Meta conversation charges on your WhatsApp Business Account.",
      "Free-form text messages are only accepted by WhatsApp inside an active 24-hour customer service window; outside that window, send an approved `template` message.",
      "Phone deregistration, two-step verification PIN mutations, template deletion, and Meta System User token endpoints are excluded.",
    ],
    keySource: {
      url: "https://developers.facebook.com/docs/whatsapp/business-management-api/get-started#system-user-access-tokens",
      steps: [
        "Open Meta Business Settings → Users → System Users and assign your WhatsApp Business Account to a System User.",
        "Generate a permanent System User access token scoped to `whatsapp_business_messaging` and `whatsapp_business_management`.",
        "Save `accessToken` in your Duang team vault.",
      ],
    },
  },
  hosts: ["https://graph.facebook.com/v23.0"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "accessToken",
        label: "System User access token",
        placeholder: "EAA...",
      },
    ],
    inject: [
      { in: "header", name: "Authorization", value: "Bearer {accessToken}" },
    ],
  },
  failure,
  operations,
};
