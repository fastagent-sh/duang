import {
  at,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, textOf, wholeOf } from "../serve";
import aFixture from "./fixtures/resolve.json" with { type: "json" };
import mxFixture from "./fixtures/resolve-mx.json" with { type: "json" };
import txtFixture from "./fixtures/resolve-txt.json" with { type: "json" };
import { logo } from "./logo";

// Cloudflare's resolver, 1.1.1.1, answers DNS questions over HTTPS in JSON for anyone, with no
// key. The one operation is `anonymous` and free.
//
// Checked against recorded responses (fixtures/, recorded with record.ts). The answer is always
// a 200 with `Status`, the DNS response code, so a name that does not exist (`Status` 3) and a
// name that has no record of the type asked for (no `Answer`) are both the miss. A question the
// resolver cannot parse, such as a record type it does not know, is a 400. A name whose
// DNSSEC does not check out is `Status` 2 with a `Comment` that says why, and is given as it is
// because that is what the resolver says about the name.
const DOH = "https://cloudflare-dns.com";

// The resolver gives a record's type as its number; the capability gives it by the name it is
// asked with. A type without a name here is written as RFC 3597 writes an unknown one, `TYPE<n>`.
const TYPE_NAMES: Readonly<Record<number, string>> = {
  1: "A",
  2: "NS",
  5: "CNAME",
  6: "SOA",
  12: "PTR",
  15: "MX",
  16: "TXT",
  28: "AAAA",
  33: "SRV",
  43: "DS",
  46: "RRSIG",
  47: "NSEC",
  48: "DNSKEY",
  50: "NSEC3",
  64: "SVCB",
  65: "HTTPS",
  257: "CAA",
};

const typeName = (value: Json | undefined): string | undefined => {
  const number = wholeOf(value);
  return number === undefined
    ? undefined
    : (TYPE_NAMES[number] ?? `TYPE${number}`);
};

const resolve: OperationDefinition = {
  name: "resolve",
  capability: {
    name: "domain.dns.lookup",
    input: (asked) => ({
      query: {
        name: asked.domain,
        ...(typeof asked.type === "string" ? { type: asked.type } : {}),
      },
    }),
    output: ({ response }) => ({
      records: entries(
        at(response.body, "Answer"),
        (item) => ({
          name: textOf(at(item, "name")),
          type: typeName(at(item, "type")),
          ttl: wholeOf(at(item, "TTL")),
          data: textOf(at(item, "data")),
        }),
        ["name", "data"],
      ),
    }),
  },
  meta: {
    summary: "The DNS records of a name, of one type.",
    description:
      "Asks Cloudflare's resolver for the records of `type` that `name` has, and returns the answer as DNS gives it: `Status` (0 is fine, 2 is a failure such as a DNSSEC error, with the reason in `Comment`), `AD` (the answer is DNSSEC-validated) and `Answer`, a list of `{ name, type, TTL, data }`. `data` is the record as text: an address for `A` and `AAAA`, `<priority> <host>` for `MX`, a quoted string for `TXT`. `type` is `A` when left out. A name that does not exist, or has no record of that type, is not an error: the call ends with no result. Set `do` to also get the DNSSEC signatures (`RRSIG` records) in the answer. Set `cd` to get the answer even when its DNSSEC validation fails, which is how a broken signature is looked at.",
    notes: [
      "The resolver caches, so a record that was just changed may still show its old value until its `TTL` runs out.",
      "A `CNAME` is followed: asking for `A` of a name that is an alias gives the `CNAME` and then the addresses.",
    ],
  },
  examples: [
    { input: { query: { name: "example.com" } } },
    { input: { query: { name: "gmail.com", type: "MX" } } },
    { input: { query: { name: "example.com", type: "TXT" } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      name: { type: "string", minLength: 1, maxLength: 253 },
      type: {
        enum: [
          "A",
          "AAAA",
          "CNAME",
          "MX",
          "NS",
          "TXT",
          "SOA",
          "CAA",
          "SRV",
          "PTR",
          "DS",
          "DNSKEY",
          "HTTPS",
          "SVCB",
          "NAPTR",
          "TLSA",
          "URI",
          "DNAME",
          "SSHFP",
          "NSEC",
          "NSEC3",
          "CDS",
          "CDNSKEY",
          "LOC",
          "SMIMEA",
          "OPENPGPKEY",
          "HINFO",
        ],
      },
      do: { type: "boolean" },
      cd: { type: "boolean" },
    },
    required: ["name"],
  }),
  noResult: {
    when: ({ response }) => {
      if (response.status !== 200) return false;
      const code = at(response.body, "Status");
      const answer = at(response.body, "Answer");
      return (
        code === 3 || (code === 0 && (!Array.isArray(answer) || !answer.length))
      );
    },
  },
  output: {
    type: "object",
    properties: {
      Status: { type: "integer" },
      Answer: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            type: { type: "integer" },
            TTL: { type: "integer" },
            data: { type: "string" },
          },
          required: ["name", "type", "data"],
        },
      },
    },
    required: ["Status"],
  },
  request: {
    baseUrl: DOH,
    method: "GET",
    path: "/dns-query",
  },
};

export const cloudflareDns: ProviderDefinition = {
  name: "cloudflare-dns",
  meta: {
    title: "Cloudflare DNS",
    topics: ["web"],
    kind: "data",
    logo,
    summary: "What a name's DNS records are, from 1.1.1.1, read with no key.",
    homepage: "https://one.one.one.one",
    documentation:
      "https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/",
    ask: [
      {
        say: "Which mail servers does gmail.com use?",
        operation: "resolve",
        sample: sampleOf(mxFixture),
        reply:
          "MX records for `gmail.com`:\n\n- `5 gmail-smtp-in.l.google.com.`\n- `10 alt1.gmail-smtp-in.l.google.com.`\n- `40 alt4.gmail-smtp-in.l.google.com.`",
      },
      {
        say: "What addresses does example.com point to?",
        operation: "resolve",
        sample: sampleOf(aFixture),
        reply:
          "A records for `example.com` (TTL 186 seconds):\n\n- `172.66.147.243`\n- `104.20.23.154`\n\nWant me to check its `AAAA` (IPv6) or `NS` records as well?",
      },
      {
        say: "Does example.com publish an SPF record?",
        operation: "resolve",
        sample: sampleOf(txtFixture),
        reply:
          '## TXT & SPF records for `example.com`\n\n| Record type | TTL | Value |\n|---|---|---|\n| **TXT (SPF)** | `300s` | `"v=spf1 -all"` |\n| **TXT** | `300s` | `"_k2n1y4vw3qtb4skdx9e7dxt97qrmmq9"` |\n\nYes — `example.com` publishes `"v=spf1 -all"`, explicitly rejecting all mail senders for the domain (DNSSEC `AD: true`).\n\nWant me to check `_dmarc.example.com` or inspect `MX` records for another domain?',
      },
    ],
    limits: [
      "It answers what the public DNS says now, not what a name's zone file holds or what it held before.",
    ],
  },
  hosts: [DOH],
  headers: { Accept: "application/dns-json" },
  anonymous: true,
  operations: [resolve],
};
