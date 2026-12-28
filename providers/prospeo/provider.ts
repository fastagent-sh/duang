import {
  at,
  filled,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { textOf } from "../serve";
import { logo } from "./logo";

// Prospeo enriches B2B people profiles and verified work emails via `POST api.prospeo.io/enrich-person`
// authenticated with `X-KEY: {key}`. Verified live on 2026-12-08:
// - HTTP 200 with `error: false` and `person` object returns profile & email details;
//   when `free_enrichment: true`, Prospeo charges 0 credits; otherwise 1 credit.
// - HTTP 400 with `error_code: "NO_MATCH"` is a clean miss (`noResult`, `billed: false`).
// - HTTP 429 is rate limited.

const ORIGIN = "https://api.prospeo.io";

function splitName(fullName: string): { first: string; last?: string } {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return { first: parts[0] ?? fullName.trim() };
  return { first: parts[0] as string, last: parts.slice(1).join(" ") };
}

function hostOf(urlOrDomain: string | undefined): string | undefined {
  if (urlOrDomain === undefined) return undefined;
  try {
    return new URL(
      urlOrDomain.includes("://") ? urlOrDomain : `https://${urlOrDomain}`,
    ).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

const enrichPerson: OperationDefinition = {
  name: "enrich-person",
  meta: {
    summary: "Enrich a B2B person profile and work email via Prospeo",
    description:
      "Enriches a person from a LinkedIn URL, email address, or name plus company website (`data`). Returns full name, current job title, work email status, LinkedIn URL, and company metadata.",
  },
  examples: [
    {
      input: {
        body: {
          data: {
            linkedin_url: "https://www.linkedin.com/in/jane-doe-example/",
          },
        },
      },
    },
  ],
  effect: "read",
  usage: {
    meters: {
      credits: {
        estimate: () => 1,
        count: ({ response }) =>
          response.status === 200 &&
          at(response.body, "error") === false &&
          at(response.body, "free_enrichment") !== true
            ? 1
            : 0,
      },
    },
  },
  input: parameters({
    body: {
      type: "object",
      properties: {
        data: {
          type: "object",
          properties: {
            first_name: { type: "string", minLength: 1 },
            last_name: { type: "string", minLength: 1 },
            full_name: { type: "string", minLength: 1 },
            company_website: { type: "string", minLength: 1 },
            company_name: { type: "string", minLength: 1 },
            linkedin_url: { type: "string", minLength: 1 },
            email: { type: "string", minLength: 3 },
          },
          additionalProperties: false,
        },
        only_verified_email: { type: "boolean" },
        enrich_mobile: { type: "boolean" },
      },
      required: ["data"],
      additionalProperties: false,
    },
  }),
  output: {
    type: "object",
    properties: {
      error: { type: "boolean" },
      free_enrichment: { type: "boolean" },
      person: { type: "object" },
      company: { type: "object" },
    },
    required: ["error"],
  },
  noResult: {
    when: ({ response }) =>
      (response.status === 400 &&
        at(response.body, "error_code") === "NO_MATCH") ||
      (response.status === 200 && !filled(at(response.body, "person"))),
    billed: false,
  },
  request: {
    method: "POST",
    path: "/enrich-person",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "people.enrich",
    input: (asked) => {
      const data: Record<string, string | undefined> = {};
      if (typeof asked.email === "string") data.email = asked.email;
      if (typeof asked.linkedin_url === "string") {
        data.linkedin_url = asked.linkedin_url;
      }
      if (typeof asked.full_name === "string") {
        const { first, last } = splitName(asked.full_name);
        data.first_name = first;
        if (last) data.last_name = last;
      }
      if (typeof asked.domain === "string") data.company_website = asked.domain;
      return { body: { data } };
    },
    output: ({ response }) => {
      const fullName =
        textOf(at(response.body, "person", "full_name")) ??
        [
          textOf(at(response.body, "person", "first_name")),
          textOf(at(response.body, "person", "last_name")),
        ]
          .filter((v): v is string => v !== undefined)
          .join(" ");
      const email = textOf(at(response.body, "person", "email", "email"));
      const domain =
        textOf(at(response.body, "company", "domain")) ??
        hostOf(textOf(at(response.body, "company", "website")));
      return {
        full_name: fullName || undefined,
        title: textOf(at(response.body, "person", "current_job_title")),
        email,
        linkedin_url: textOf(at(response.body, "person", "linkedin_url")),
        company: textOf(at(response.body, "company", "name")),
        domain,
      };
    },
  },
};

export const prospeo: ProviderDefinition = {
  name: "prospeo",
  meta: {
    title: "Prospeo",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary: "B2B person profile enrichment and verified work email discovery.",
    homepage: "https://prospeo.io",
    documentation: "https://prospeo.io/api-docs",
    ask: [
      {
        say: "Enrich Jane Doe's profile via Prospeo.",
        operation: "enrich-person",
      },
    ],
    keySource: {
      url: "https://prospeo.io/",
      steps: [
        "Sign in to Prospeo and open API settings.",
        "Copy your API key (`X-KEY`).",
      ],
    },
  },
  hosts: [ORIGIN],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "X-KEY", value: "{key}" }],
  },
  failure: ({ response }) =>
    response.status === 429
      ? "rate_limited"
      : response.status === 402
        ? "provider_rejected"
        : undefined,
  operations: [enrichPerson],
};
