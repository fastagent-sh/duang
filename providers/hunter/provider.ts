import {
  type Answered,
  at,
  filled,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import findEmailFixture from "./fixtures/find-email.json" with { type: "json" };
import verifyEmailFixture from "./fixtures/verify-email.json" with {
  type: "json",
};
import { logo } from "./logo";

// Hunter finds the most likely email address of a person at a company. Each response says in
// `x-credits-used` how many credits the call took, and that is what a call is metered at.
//
// Hunter's status codes are not the usual ones. A 403 means the rate limit was reached (the default
// reading is a refused credential, which would stop the call to have a connection mended), and a 429
// means the plan's credits are used up. A 401 is the key Hunter does not know. Hunter does not
// charge when it finds no address.
//
// Checked against recorded responses (fixtures/, recorded with record.ts): a search that finds
// nothing is a 200 whose `data` has every field null, including the address, with no credit used; a
// found address of one that Hunter only worked out from the company's pattern (`provenance` is
// `inferred`) still costs a credit; and an unknown key is a 401. Not recorded, taken from the
// documentation: the 403 and the 429. The same search asked again a few minutes later gave
// another address, one seen on the web (`provenance` `found`, with sources), where the first had
// been worked out: Hunter goes on looking after it has answered, so an answer is not final.
/** What Hunter says it took, in credits. */
const credits = ({ response }: Answered): number | null => {
  const said = response.headers["x-credits-used"];
  const count = Number(said);
  return said === undefined || !Number.isFinite(count) ? null : count;
};

/** Metered by the credits it takes, of which a call takes `most`. */
const metered = (most: number): UsageDefinition => ({
  meters: { credits: { estimate: () => most, count: credits } },
});

export const hunter: ProviderDefinition = {
  name: "hunter",
  meta: {
    title: "Hunter",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary: "Finds the email address of a person at a company.",
    homepage: "https://hunter.io",
    ask: [
      {
        say: "Find the email address of Jane Doe at reddit.com.",
        operation: "find-email",
        sample: sampleOf(findEmailFixture),
        reply:
          "## jane.doe@example.com\n\n| Field | Value |\n|---|---|\n| **Person** | Jane Doe, at Reddit |\n| **Confidence** | 81 out of 100 |\n| **How it was found** | Generated from the company’s email pattern, not found on any page |\n| **Verification** | Valid on 6 Nov 2026 |\n\nOne caution: reddit.com accepts mail for any address, so “valid” does not prove that this mailbox exists.\n\nWant me to run a deeper check, or look for another contact at Reddit?",
      },
      {
        say: "Check whether jane.doe@example.com can receive mail.",
        operation: "verify-email",
        sample: sampleOf(verifyEmailFixture),
        reply:
          "Yes, **jane.doe@example.com** is deliverable, with a score of 90 out of 100.\n\n- The format is valid and the domain has mail servers\n- The mail server accepted the address when asked\n- It is not a disposable or free webmail address\n- reddit.com does not accept every address blindly, so this result can be relied on\n\nIt is safe to send to.",
      },
    ],
    documentation: "https://hunter.io/api-documentation/v2#email-finder",
    keySource: {
      url: "https://hunter.io/api-keys",
      steps: [
        "Sign in to Hunter and open the API keys page.",
        "Copy your key.",
      ],
    },
  },
  hosts: ["https://api.hunter.io"],
  headers: { Accept: "application/json" },
  // In a header, so that the key is in no address that is logged.
  auth: { inject: [{ in: "header", name: "X-API-KEY", value: "{key}" }] },
  operations: [
    {
      name: "find-email",
      meta: {
        summary: "The most likely email address of a person at a company.",
        description:
          "Finds the email address of the person with this full name at the company with this domain, and says how sure it is: a score, whether the company accepts any address, how it was verified, and the pages it was seen on. `max_duration` is how many seconds Hunter may look for, from 3 to 20: longer can give a better answer.",
        notes: [
          "Hunter charges a credit only when it finds an address.",
          "An address Hunter did not see on a page is worked out from the company's usual pattern; its `provenance` says which it is.",
        ],
      },
      examples: [
        {
          input: {
            query: { domain: "reddit.com", full_name: "Jane Doe" },
          },
        },
        {
          input: {
            query: {
              domain: "reddit.com",
              full_name: "Jane Doe",
              max_duration: 20,
            },
          },
        },
      ],
      effect: "read",
      input: parameters({
        query: {
          domain: { type: "string", minLength: 1 },
          full_name: { type: "string", minLength: 1 },
          max_duration: { type: "integer", minimum: 3, maximum: 20 },
        },
        required: ["domain", "full_name"],
      }),
      capability: {
        name: "people.email.find",
        input: (asked) => ({
          query: { domain: asked.domain, full_name: asked.full_name },
        }),
        output: ({ response }) => ({
          email: at(response.body, "data", "email"),
        }),
      },
      // The rate limit, not a refusal of the key.
      failure: ({ response }) =>
        response.status === 403 ? "rate_limited" : undefined,
      noResult: {
        // Only an answer, not an error, can say that no address was found.
        when: ({ response }) =>
          response.status === 200 &&
          !filled(at(response.body, "data", "email")),
      },
      output: {
        type: "object",
        properties: {
          data: {
            type: "object",
            properties: {
              email: { type: "string", minLength: 3 },
              score: { type: "integer" },
              provenance: { type: "string" },
            },
            required: ["email"],
          },
        },
        required: ["data"],
      },
      // Hunter's documentation: a credit for an address found, and none for one not found.
      usage: metered(1),
      request: { method: "GET", path: "/v2/email-finder" },
    },
    {
      name: "verify-email",
      meta: {
        summary: "Whether an email address can receive mail.",
        description:
          "Checks, without sending anything, whether the mailbox of an address exists, and says what it found: its status, a score, whether the company's mail server takes every address, and the pages the address was seen on. A status other than `valid` and `invalid` means Hunter could not tell.",
        notes: [
          "Hunter takes more than twenty seconds for some addresses and answers 202 until it is done; this call does not wait, and treats it as not available for now.",
        ],
      },
      examples: [{ input: { query: { email: "jane.doe@example.com" } } }],
      effect: "read",
      input: parameters({
        query: { email: { type: "string", minLength: 3 } },
        required: ["email"],
      }),
      capability: {
        name: "people.email.verify",
        input: (asked) => ({ query: { email: asked.email } }),
        output: ({ response }) => ({
          valid: at(response.body, "data", "status") === "valid",
        }),
      },
      failure: ({ response }) => {
        switch (response.status) {
          // The rate limit, not a refusal of the key.
          case 403:
            return "rate_limited";
          // Not done yet, which Hunter says with a success status: asking again gives the answer.
          case 202:
          // The address's mail server answered in a way Hunter could not read.
          case 222:
            return "provider_unavailable";
          default:
            return undefined;
        }
      },
      // Hunter could not tell: the mail server takes every address, is a webmail or throwaway
      // service, or the check failed. Any status that is not a yes or a no is read so.
      noResult: {
        when: ({ response }) => {
          const status = at(response.body, "data", "status");
          return (
            response.status === 200 &&
            status !== "valid" &&
            status !== "invalid"
          );
        },
      },
      output: {
        type: "object",
        properties: {
          data: {
            type: "object",
            properties: {
              status: { enum: ["valid", "invalid"] },
              score: { type: "integer" },
              accept_all: { type: "boolean" },
            },
            required: ["status"],
          },
        },
        required: ["data"],
      },
      // Half a credit, as the recording shows.
      usage: metered(0.5),
      request: { method: "GET", path: "/v2/email-verifier" },
    },
  ],
};
