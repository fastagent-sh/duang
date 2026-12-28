import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that finds a phone number has in common: the person's LinkedIn profile in, a
// number in E.164 form out. A provider that takes a name and a company instead, or answers later
// by webhook, is not one that can serve this yet. What a provider adds (the kind of line, a
// confidence) means something different from one provider to the next, so it is not here; a caller
// who wants it asks for the provider's own answer.
export const peoplePhoneFind: CapabilityDefinition = {
  name: "people.phone.find",
  meta: {
    title: "Find a phone number",
    topics: ["gtm"],
    subject: "people",
    summary: "Find a person's phone number from their LinkedIn profile.",
    description:
      "Asks the providers that serve it, one after another, until one finds the phone number of the person whose LinkedIn profile this is. `linkedin_url` is the profile address, such as `https://www.linkedin.com/in/jane-doe-example`. Returns the number in E.164 form (`+14155550123`). A provider that has no number is not an error: when none has, the call ends with no result.",
    notes: [
      "Coverage is narrow: a provider may find only numbers in one country (Findymail finds only US numbers) and none for people in the EU, so no result is common.",
      "Most providers charge only when they find a number, and charge more for it than for an email address.",
    ],
  },
  input: {
    type: "object",
    properties: { linkedin_url: { type: "string", minLength: 1 } },
    required: ["linkedin_url"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: { phone: { type: "string", minLength: 3 } },
    required: ["phone"],
  },
  examples: [
    { input: { linkedin_url: "https://www.linkedin.com/in/jane-doe-example" } },
    { input: { linkedin_url: "janedoe" } },
  ],
};
