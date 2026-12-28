import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// Whether a mailbox exists: one email address in, a yes or a no out. A provider that cannot tell,
// because the company's mail server takes every address or the check did not finish, has no
// answer, which is not a no: the call goes on to the next provider.
export const peopleEmailVerify: CapabilityDefinition = {
  name: "people.email.verify",
  meta: {
    title: "Verify an email address",
    topics: ["gtm"],
    subject: "people",
    summary: "Check whether an email address can receive mail.",
    description:
      "Asks the providers that serve it, one after another, whether the mailbox of this address exists, without sending it anything. A provider that cannot tell, such as for a company whose mail server accepts every address, is not an answer: the next is asked, and when none can tell the call ends with no result.",
    notes: [
      "`valid: false` means the provider says the address does not take mail, or, for a provider that does not tell the two apart, that it could not confirm that it does.",
      "Verifying an address costs a credit with most providers, whatever the answer.",
    ],
  },
  input: {
    type: "object",
    properties: {
      email: { type: "string", pattern: "^[^@\\s]+@[^@\\s]+$" },
    },
    required: ["email"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: { valid: { type: "boolean" } },
    required: ["valid"],
  },
  examples: [
    { input: { email: "jane.doe@example.com" } },
    { input: { email: "jane.doe@example.com" } },
  ],
};
