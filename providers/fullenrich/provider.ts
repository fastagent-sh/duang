import {
  at,
  filled,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { textOf } from "../serve";
import enrichBulkFixture from "./fixtures/enrich-bulk.json" with {
  type: "json",
};
import { logo } from "./logo";

// FullEnrich runs a multi-vendor waterfall to find verified work emails and phone numbers via an
// async two-step REST API (`POST /api/v1/contact/enrich/bulk` -> poll `GET /api/v1/contact/enrich/bulk/{enrichment_id}`
// until `status === "FINISHED"`). Authenticated via `Authorization: Bearer {key}`.
// Verified live on 2026-12-08: 1 credit per found email (`cost.credits`).

const ORIGIN = "https://app.fullenrich.com";

function splitName(fullName: string): { first: string; last: string } {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) {
    return { first: parts[0] ?? fullName.trim(), last: "" };
  }
  return {
    first: parts[0] as string,
    last: parts.slice(1).join(" "),
  };
}

const getEnrichment: OperationDefinition = {
  name: "get-enrichment",
  meta: {
    summary: "Fetch FullEnrich enrichment job status and enriched contacts",
    description:
      "Retrieves the status (`IN_PROGRESS`, `FINISHED`, `CANCELED`, `CREDITS_INSUFFICIENT`) and waterfall-enriched contact emails for a previously submitted FullEnrich `enrichment_id`.",
  },
  examples: [
    {
      input: {
        path: { enrichment_id: "00000000-0000-4000-8000-000000000001" },
      },
    },
  ],
  effect: "read",
  input: parameters({
    path: {
      enrichment_id: { type: "string", minLength: 1 },
    },
  }),
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      status: { type: "string" },
      datas: { type: "array" },
    },
    required: ["status"],
  },
  request: {
    method: "GET",
    path: "/api/v1/contact/enrich/bulk/{enrichment_id}",
    headers: { accept: "application/json" },
  },
};

const enrichBulk: OperationDefinition = {
  name: "enrich-bulk",
  meta: {
    summary: "Run FullEnrich multi-vendor waterfall contact enrichment",
    description:
      "Submits one or more contacts (`firstname`, `lastname`, `domain`, optional `linkedin_url`, `enrich_fields`) to FullEnrich's async waterfall and polls until `FINISHED`, returning the best verified work email.",
  },
  examples: [
    {
      input: {
        body: {
          name: "duang-fixture",
          datas: [
            {
              firstname: "Jane",
              lastname: "Doe",
              domain: "hubspot.com",
              enrich_fields: ["contact.emails"],
            },
          ],
        },
      },
    },
  ],
  effect: "read",
  usage: {
    meters: {
      credits: {
        estimate: () => 1,
        count: ({ response }) => {
          const credits = at(response.body, "cost", "credits");
          if (typeof credits === "number" && Number.isFinite(credits)) {
            return credits;
          }
          return response.status === 200 &&
            filled(
              at(response.body, "datas", 0, "contact", "most_probable_email"),
            )
            ? 1
            : 0;
        },
      },
    },
  },
  async: {
    task: ({ response }) => {
      const id = at(response.body, "enrichment_id");
      return typeof id === "string" && id.length > 0 ? id : null;
    },
    poll: {
      operation: "get-enrichment",
      input: ({ task }) => ({ path: { enrichment_id: task } }),
    },
    state: ({ response }) => {
      const state = at(response.body, "status");
      return typeof state === "string" ? state : null;
    },
    succeeded: ["FINISHED"],
    failed: ["CANCELED", "CREDITS_INSUFFICIENT"],
    result: {
      operation: "get-enrichment",
      input: ({ task }) => ({ path: { enrichment_id: task } }),
    },
    interval: 3,
  },
  input: parameters({
    body: {
      type: "object",
      properties: {
        name: { type: "string", minLength: 1 },
        datas: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            properties: {
              firstname: { type: "string", minLength: 1 },
              lastname: { type: "string" },
              domain: { type: "string", minLength: 1 },
              company_name: { type: "string", minLength: 1 },
              linkedin_url: { type: "string", minLength: 1 },
              enrich_fields: {
                type: "array",
                items: { type: "string" },
              },
            },
            additionalProperties: false,
          },
        },
      },
      required: ["name", "datas"],
      additionalProperties: false,
    },
  }),
  output: {
    type: "object",
    properties: {
      enrichment_id: { type: "string" },
      status: { type: "string" },
      datas: { type: "array" },
    },
  },
  noResult: {
    when: ({ response }) =>
      response.status === 200 &&
      at(response.body, "status") === "FINISHED" &&
      !filled(
        at(response.body, "datas", 0, "contact", "most_probable_email"),
      ) &&
      !filled(at(response.body, "datas", 0, "contact", "emails", 0, "email")),
    billed: false,
  },
  request: {
    method: "POST",
    path: "/api/v1/contact/enrich/bulk",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "people.email.find",
    input: (asked) => {
      const { first, last } = splitName(String(asked.full_name));
      return {
        body: {
          name: "duang-email-find",
          datas: [
            {
              firstname: first,
              ...(last ? { lastname: last } : {}),
              domain: String(asked.domain),
              enrich_fields: ["contact.emails"],
            },
          ],
        },
      };
    },
    output: ({ response }) => ({
      email:
        textOf(
          at(response.body, "datas", 0, "contact", "most_probable_email"),
        ) ??
        textOf(at(response.body, "datas", 0, "contact", "emails", 0, "email")),
    }),
  },
};

export const fullenrich: ProviderDefinition = {
  name: "fullenrich",
  meta: {
    title: "FullEnrich",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "Multi-source B2B email and phone waterfall enrichment aggregating 15+ data vendors.",
    homepage: "https://fullenrich.com",
    documentation: "https://docs.fullenrich.com",
    ask: [
      {
        say: "Find Jane Doe's work email at hubspot.com using FullEnrich's waterfall.",
        operation: "enrich-bulk",
        sample: sampleOf(enrichBulkFixture),
        reply:
          "FullEnrich queued the waterfall enrichment job and resolved **jane.doe@example.com** (`HIGH_PROBABILITY`).",
      },
    ],
    keySource: {
      url: "https://app.fullenrich.com/app/",
      steps: [
        "Sign in to FullEnrich and open Settings -> API Keys.",
        "Create an API key and copy it.",
      ],
    },
  },
  hosts: [ORIGIN],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure: ({ response }) =>
    response.status === 429
      ? "rate_limited"
      : response.status === 402
        ? "provider_rejected"
        : undefined,
  operations: [enrichBulk, getEnrichment],
};
