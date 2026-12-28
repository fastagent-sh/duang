import {
  at,
  decline,
  type Json,
  type JsonSchema,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { listOf, textOf } from "../serve";
import comFixture from "./fixtures/domain-com.json" with { type: "json" };
import orgFixture from "./fixtures/domain-org.json" with { type: "json" };
import { domains } from "./generated/domains";
import { logo } from "./logo";
import { numbers, ORIGINS } from "./more";
import { domainOperation } from "./shared";

// RDAP is the registration data protocol that replaced WHOIS: who a domain is registered with,
// when it was created and when it expires, its status and its name servers, as JSON. Each registry
// answers for its own domains at its own address, so there is one operation for each registry
// served here. They answer anyone, so every operation is `anonymous` and free.
//
// Checked against recorded responses (fixtures/, recorded with record.ts). A domain that is not
// registered is a 404, which is the miss. The general bootstrap service, `rdap.org`, answers by
// redirecting to the registry, and duang does not follow redirects, so a registry is asked
// directly. Verisign answers for `.com` and `.net`, and Public Interest Registry for `.org`. The
// names of people and organisations behind a domain are redacted by the registries, as the law of
// most countries now requires.
//
// Verisign closes the connection after its 404 for a domain that is not registered, without saying
// how long the answer is. Node's fetch reads that 404 on a connection that has not been used and
// fails on one that has, so an unregistered `.com` or `.net` can come back as a failed request
// (`provider_unavailable`) instead of the miss; asking again is the way through. Public Interest
// Registry's 404 has no such fault.
//
// The registries of other top-level domains are written by generate.ts from IANA's bootstrap file
// (see it for which have an operation), and the registries of IP addresses and AS numbers, with
// IANA's tables of which holds what, are in more.ts. Not here: the registry of each of the other
// 540 or so small top-level domains, which `bootstrap-dns` lists, and the lookups of name servers
// and of domains by search, which registries answer differently.
const VERISIGN = "https://rdap.verisign.com";
const PIR = "https://rdap.publicinterestregistry.org";

const output = {
  type: "object",
  properties: {
    objectClassName: { type: "string" },
    ldhName: { type: "string" },
    status: { type: "array", items: { type: "string" } },
    events: { type: "array" },
  },
  required: ["objectClassName"],
} as const;

const description = (tlds: string) =>
  `Returns the registration of a ${tlds} domain: \`ldhName\`, \`status\` (such as \`client transfer prohibited\`), \`events\` (\`registration\`, \`expiration\`, \`last changed\`, each with an \`eventDate\`), \`nameservers\`, \`entities\` (the registrar, with its name and IANA id; the registrant is redacted) and \`secureDNS\`. \`name\` is the registered domain, such as \`example.com\`, not a host under it; for \`.com\` and \`.net\`, \`tld\` is its top-level domain. A domain that is not registered is not an error: the call ends with no result.`;

const domain = (
  name: string,
  summary: string,
  tlds: string,
  path: Readonly<Record<string, JsonSchema>>,
  request: OperationDefinition["request"],
  example: Readonly<Record<string, Json>>,
  notes?: string[],
): OperationDefinition => ({
  name,
  meta: {
    summary,
    description: description(tlds),
    ...(notes === undefined ? {} : { notes }),
  },
  examples: [{ input: { path: example } }],
  effect: "read",
  anonymous: true,
  input: parameters({ path }),
  noResult: { when: ({ response }) => response.status === 404 },
  output,
  request,
});

/**
 * How a registry's lookup serves `domain.whois.lookup`: it declines a domain under a top-level
 * domain it does not hold, so that the next registry is asked.
 */
const whois = (
  holds: (tld: string) => boolean,
  declined: string,
  given: (name: string, tld: string) => Readonly<Record<string, Json>>,
): NonNullable<OperationDefinition["capability"]> => ({
  name: "domain.whois.lookup",
  input: (asked) => {
    const name = String(asked.domain).toLowerCase();
    const tld = name.split(".").pop() ?? "";
    if (!holds(tld)) return decline(declined, "domain");
    return given(name, tld);
  },
  output: ({ response }) => {
    const events = listOf(at(response.body, "events"));
    const eventDate = (action: string) =>
      textOf(
        at(
          events.find(
            (e) => textOf(at(e, "eventAction"))?.toLowerCase() === action,
          ),
          "eventDate",
        ),
      );
    const status = listOf(at(response.body, "status")).filter(
      (s): s is string => typeof s === "string" && s !== "",
    );
    const nameservers = listOf(at(response.body, "nameservers")).flatMap(
      (ns) => {
        const host = textOf(at(ns, "ldhName"));
        return host === undefined ? [] : [host.toLowerCase()];
      },
    );
    return {
      domain: textOf(at(response.body, "ldhName"))?.toLowerCase(),
      status: status.length > 0 ? status : undefined,
      registered_at: eventDate("registration"),
      expires_at: eventDate("expiration"),
      updated_at: eventDate("last changed"),
      nameservers: nameservers.length > 0 ? nameservers : undefined,
    };
  },
});

const label = "[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?";

export const rdap: ProviderDefinition = {
  name: "rdap",
  meta: {
    title: "RDAP",
    topics: ["web"],
    kind: "data",
    logo,
    summary:
      "Who a domain is registered with and when it expires, and who holds an IP address or AS number.",
    homepage: "https://www.icann.org/rdap",
    documentation: "https://www.icann.org/rdap",
    ask: [
      {
        say: "When does example.com expire, and who is its registrar?",
        operation: "domain-com-net",
        sample: sampleOf(comFixture),
        reply:
          "`example.com` expires on **August 13, 2027** (`2027-08-13T04:00:00Z`), was registered on August 14, 1995, and its registrar is **RESERVED-Internet Assigned Numbers Authority**.",
      },
      {
        say: "When was wikipedia.org registered?",
        operation: "domain-org",
        sample: sampleOf(orgFixture),
        reply:
          "`wikipedia.org` was registered on **January 13, 2001** (`2001-01-13T00:12:14.754Z`) and expires on January 13, 2027.",
      },
    ],
    limits: [
      "It reads about 650 of the 1,200 top-level domains that have an RDAP server; `bootstrap-dns` lists the rest.",
      "Many country domains (such as .io, .de, .cn and .jp) have no RDAP server at all.",
      "Who owns a domain is redacted by the registries, so it gives the registrar and the dates, not the owner.",
    ],
  },
  // Several top-level domains can be served at one address, with other paths.
  hosts: [
    ...new Set([
      VERISIGN,
      PIR,
      ...domains.map((registry) => registry.origin),
      ...ORIGINS,
    ]),
  ],
  headers: { Accept: "application/rdap+json" },
  anonymous: true,
  operations: [
    {
      ...domain(
        "domain-com-net",
        "Who owns a .com or .net domain and when it expires: the registrar, dates, status and name servers.",
        "`.com` or `.net`",
        {
          tld: { enum: ["com", "net"] },
          name: { type: "string", pattern: `^(?:${label}\\.)+(?:com|net)$` },
        },
        {
          baseUrl: VERISIGN,
          method: "GET",
          path: "/{tld}/v1/domain/{name}",
        },
        { tld: "com", name: "example.com" },
        [
          "Verisign can answer a domain that is not registered in a way that fails as a request instead of ending with no result; ask again if it does.",
        ],
      ),
      capability: whois(
        (tld) => tld === "com" || tld === "net",
        "serves .com and .net domains only",
        (name, tld) => ({ path: { tld, name } }),
      ),
    },
    {
      ...domain(
        "domain-org",
        "The registration of a .org domain: registrar, dates, status and name servers.",
        "`.org`",
        { name: { type: "string", pattern: `^(?:${label}\\.)+org$` } },
        { baseUrl: PIR, method: "GET", path: "/rdap/domain/{name}" },
        { name: "wikipedia.org" },
      ),
      capability: whois(
        (tld) => tld === "org",
        "serves .org domains only",
        (name) => ({ path: { name } }),
      ),
    },
    ...domains.map((registry) =>
      // A capability's operations each answer one of its at most three examples, so besides
      // Verisign and PIR it is served by the registry of the most top-level domains, which has
      // `.ai` and `.info` among them. Any other registry is reached by a request to its operation.
      registry.name === "domain-identity-digital"
        ? {
            ...domainOperation(registry),
            capability: whois(
              (tld) => registry.tlds.includes(tld),
              `serves only the ${registry.tlds.length} top-level domains of Identity Digital`,
              (name) => ({ path: { name } }),
            ),
          }
        : domainOperation(registry),
    ),
    ...numbers,
  ],
};
