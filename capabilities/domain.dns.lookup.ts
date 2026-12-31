import type { CapabilityDefinition } from "@duang-ai/engine/definition";
import { dnsRecordTypes } from "./dns";

// What every DNS resolver has in common: a domain name and record type in, and the resolved DNS
// records (name, type, ttl, data) out.
export const domainDnsLookup: CapabilityDefinition = {
  name: "domain.dns.lookup",
  meta: {
    title: "Look up DNS records for a domain",
    topics: ["web"],
    subject: "domains",
    summary:
      "Resolve live DNS records including A, AAAA, MX, TXT, PTR, HTTPS, TLSA and DNSKEY.",
    description:
      "Asks the providers that serve it, one after another, to resolve DNS records of `type` (`A` unless another is given) for `domain`. Returns `records`, each with `name`, `type` (by name, such as `MX`), `ttl` and `data`. A domain with no records of that type ends with no result.",
    notes: [
      `Supported record types: ${dnsRecordTypes.join(", ")}.`,
      "For PTR, supply a reverse DNS name such as `1.1.1.1.in-addr.arpa`. TTLs reflect the resolver cache.",
    ],
  },
  input: {
    type: "object",
    properties: {
      domain: { type: "string", minLength: 1, maxLength: 253 },
      type: {
        enum: dnsRecordTypes,
      },
    },
    required: ["domain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      records: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            type: { type: "string" },
            ttl: { type: "integer" },
            data: { type: "string" },
          },
          required: ["name", "data"],
        },
      },
    },
    required: ["records"],
  },
  examples: [
    { input: { domain: "example.com" } },
    { input: { domain: "example.com", type: "TXT" } },
  ],
};
