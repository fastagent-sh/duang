import {
  type Answered,
  at,
  filled,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import findEmailFixture from "./fixtures/find-email.json" with { type: "json" };
import verifyEmailFixture from "./fixtures/verify-email.json" with {
  type: "json",
};
import { logo } from "./logo";

// Findymail finds the work email address of a person at a company, verifies it, and finds a phone
// number from a LinkedIn profile. All three endpoints are metered in `credits`:
// - `find-email`: 1 credit when a non-empty `contact.email` is found; 0 on misses and errors.
// - `verify-email`: 1 verification credit on every 2xx response (confirmed live against
//   `/api/credits` on 2026-11-20); 0 on errors.
// - `find-phone`: 10 credits when a non-empty `phone` is found; 0 on misses and errors.
//
// A call without a `webhook_url` is answered at once; with one, Findymail answers later to that
// address, so the definition does not offer it. A 402 means the credits are used up and a 423 that
// the subscription is paused: neither is the key's fault, and both are read as `provider_rejected`,
// which a capability call goes on from. A 429 is the plan's usage limit.
//
// Checked against recorded responses (fixtures/, recorded with record.ts): a search that finds
// nothing is a 200 whose `contact` has a null `email` and the name that was asked for, and an
// unknown token is a 401, on the phone finder as well. The phone finder answers a profile that does
// not exist with a 200 and a null `phone` and `line_type`, whether it is given the profile's address
// or its username alone. Not recorded, taken from the documentation: the 402, 423 and 429, and a
// phone number found, which would be a real person's number in the repository.

const isOk = (status: number): boolean => status >= 200 && status < 300;
export const findymail: ProviderDefinition = {
  name: "findymail",
  meta: {
    title: "Findymail",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary: "Finds the work email address of a person at a company.",
    homepage: "https://www.findymail.com",
    ask: [
      {
        say: "Find Jane Doe’s work email at reddit.com.",
        operation: "find-email",
        sample: sampleOf(findEmailFixture),
        reply:
          "Findymail found a work email for Jane Doe:\n\n**jane.doe@example.com**\n\nIt has no company name, job title or location on record for the person, only the name, the email and the domain reddit.com.\n\nWant me to verify the address before you use it?",
      },
      {
        say: "Check whether jane.doe@example.com can receive mail.",
        operation: "verify-email",
        sample: sampleOf(verifyEmailFixture),
        reply:
          "Yes, **jane.doe@example.com** is verified: Findymail confirmed that the mailbox exists.\n\n- **Verified:** yes\n- **Mail provider:** Google\n\nIt is safe to send to.",
      },
    ],
    documentation: "https://app.findymail.com/docs/",
    keySource: {
      url: "https://app.findymail.com/user/api-tokens",
      steps: [
        "Sign in to Findymail and open the API tokens page.",
        "Create a token and copy it.",
      ],
    },
  },
  hosts: ["https://app.findymail.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure: ({ response }) =>
    response.status === 402 || response.status === 423
      ? "provider_rejected"
      : undefined,
  operations: [
    {
      name: "find-email",
      meta: {
        summary: "The work email address of a person at a company.",
        description:
          "Finds the email address of the person with this full name at the company with this domain, and returns it with the name and domain it was found for. `domain` may also be the company's name, but a domain gives better results.",
        notes: ["Findymail charges a credit only when it finds an address."],
      },
      examples: [
        { input: { body: { name: "Jane Doe", domain: "reddit.com" } } },
      ],
      effect: "read",
      usage: {
        meters: {
          credits: {
            estimate: () => 1,
            count: ({ response }: Answered) =>
              isOk(response.status) &&
              filled(at(response.body, "contact", "email"))
                ? 1
                : 0,
          },
        },
      },
      input: parameters({
        body: {
          type: "object",
          properties: {
            name: { type: "string", minLength: 1 },
            domain: { type: "string", minLength: 1 },
          },
          required: ["name", "domain"],
        },
      }),
      capability: {
        name: "people.email.find",
        input: (asked) => ({
          body: { name: asked.full_name, domain: asked.domain },
        }),
        output: ({ response }) => ({
          email: at(response.body, "contact", "email"),
        }),
      },
      // Only an answer, not an error, can say that no address was found.
      noResult: {
        when: ({ response }) =>
          response.status === 200 &&
          !filled(at(response.body, "contact", "email")),
      },
      output: {
        type: "object",
        properties: {
          contact: {
            type: "object",
            properties: {
              name: { type: "string" },
              domain: { type: "string" },
              email: { type: "string", minLength: 3 },
            },
            required: ["email"],
          },
        },
        required: ["contact"],
      },
      request: {
        method: "POST",
        path: "/api/search/name",
      },
    },
    {
      name: "verify-email",
      meta: {
        summary: "Whether an email address can receive mail.",
        description:
          "Checks, without sending anything, whether the mailbox of an address exists, and returns the answer with the mail provider that hosts it.",
        notes: [
          "Findymail takes a verification credit for every check, whatever the answer.",
          "`verified: false` is not told apart from a check that could not be completed.",
        ],
      },
      examples: [{ input: { body: { email: "jane.doe@example.com" } } }],
      effect: "read",
      usage: {
        meters: {
          credits: {
            estimate: () => 1,
            count: ({ response }: Answered) => (isOk(response.status) ? 1 : 0),
          },
        },
      },
      input: parameters({
        body: {
          type: "object",
          properties: { email: { type: "string", minLength: 3 } },
          required: ["email"],
        },
      }),
      capability: {
        name: "people.email.verify",
        input: (asked) => ({ body: { email: asked.email } }),
        output: ({ response }) => ({ valid: at(response.body, "verified") }),
      },
      // An answer that says neither yes nor no.
      noResult: {
        billed: true,
        when: ({ response }) =>
          response.status === 200 &&
          (at(response.body, "verified") ?? null) === null,
      },
      output: {
        type: "object",
        properties: {
          email: { type: "string" },
          verified: { type: "boolean" },
          provider: { type: "string" },
        },
        required: ["verified"],
      },
      request: {
        method: "POST",
        path: "/api/verify",
      },
    },
    {
      name: "find-phone",
      meta: {
        summary:
          "The mobile or landline number of a person, from their LinkedIn profile.",
        description:
          "Finds the phone number of the person whose LinkedIn profile this is, in E.164 form (`+14155550123`), with whether the line is a mobile or a landline. `linkedin_url` is the profile address, or just its username.",
        notes: [
          "Findymail finds only US numbers, and returns nothing for people in the EU.",
          "Findymail takes 10 finder credits when it finds a number and nothing when it does not.",
        ],
      },
      examples: [
        {
          input: {
            body: {
              linkedin_url: "https://www.linkedin.com/in/jane-doe-example",
            },
          },
        },
        { input: { body: { linkedin_url: "jane-doe-example" } } },
      ],
      effect: "read",
      usage: {
        meters: {
          credits: {
            estimate: () => 10,
            count: ({ response }: Answered) =>
              isOk(response.status) && filled(at(response.body, "phone"))
                ? 10
                : 0,
          },
        },
      },
      input: parameters({
        body: {
          type: "object",
          properties: { linkedin_url: { type: "string", minLength: 1 } },
          required: ["linkedin_url"],
        },
      }),
      capability: {
        name: "people.phone.find",
        input: (asked) => ({ body: { linkedin_url: asked.linkedin_url } }),
        output: ({ response }) => ({ phone: at(response.body, "phone") }),
      },
      // Only an answer, not an error, can say that no number was found: a null `phone`, and no
      // charge.
      noResult: {
        when: ({ response }) =>
          response.status === 200 && !filled(at(response.body, "phone")),
      },
      output: {
        type: "object",
        properties: {
          phone: { type: "string", minLength: 3 },
          line_type: { type: ["string", "null"] },
        },
        required: ["phone"],
      },
      request: {
        method: "POST",
        path: "/api/search/phone",
      },
    },
  ],
};
