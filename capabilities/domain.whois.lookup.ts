import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every domain registration (RDAP / WHOIS) lookup has in common: a domain name in, and its
// canonical name, statuses, registration/expiration timestamps and nameservers out.
export const domainWhoisLookup: CapabilityDefinition = {
  name: "domain.whois.lookup",
  meta: {
    title: "Look up domain registration (RDAP / WHOIS)",
    topics: ["web"],
    subject: "domains",
    summary:
      "Get registration dates, expiration date, status flags, and nameservers for a domain.",
    description:
      "Asks the providers that serve it, one after another, for registration records of `domain` (such as `example.com`). Returns `domain` and, where the registry publishes them, `status`, `registered_at`, `expires_at`, `updated_at` and `nameservers`. An unregistered domain ends with no result.",
    notes: [
      "Asks the RDAP registries of Verisign (.com, .net), Public Interest Registry (.org) and Identity Digital (about 450 top-level domains, such as .ai and .info).",
      "The registry of another top-level domain is an operation of the `rdap` provider: `discover` with `provider: rdap` lists them, and a call sends its request.",
    ],
  },
  input: {
    type: "object",
    properties: {
      domain: {
        type: "string",
        pattern:
          "^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,24}$",
      },
    },
    required: ["domain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      domain: { type: "string" },
      status: { type: "array", items: { type: "string" } },
      registered_at: { type: "string" },
      expires_at: { type: "string" },
      updated_at: { type: "string" },
      nameservers: { type: "array", items: { type: "string" } },
    },
    required: ["domain"],
  },
  examples: [
    { input: { domain: "example.com" } },
    { input: { domain: "wikipedia.org" } },
    { input: { domain: "nic.info" } },
  ],
};
