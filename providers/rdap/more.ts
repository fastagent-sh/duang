import type {
  NoResultRule,
  OperationDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { rdapObject, redirected } from "./shared";

// The registries of internet numbers: the five Regional Internet Registries, each of which answers
// for the addresses and AS numbers it was given, and for the organisations and people that hold
// them. A query for what another registry holds is answered with a redirect to it, which duang
// does not follow, so it is rejected and the operation of the right registry is the one to use;
// `bootstrap-ipv4`, `bootstrap-ipv6` and `bootstrap-asn` say which holds what.
//
// Checked: each registry was sent an address, an AS number and a handle once, outside the
// repository, and answered with `application/rdap+json`. The addresses and AS numbers that
// belong to another registry were redirected (a 301, 302 or 303).

interface Registry {
  readonly name: string;
  readonly origin: string;
  /** Where its lookups are, under the origin. */
  readonly base: string;
  readonly region: string;
  readonly ip: string;
  readonly asn: number;
  readonly handle: string;
}

const REGISTRIES: readonly Registry[] = [
  {
    name: "arin",
    origin: "https://rdap.arin.net",
    base: "/registry",
    region: "North America and parts of the Caribbean",
    ip: "8.8.8.8",
    asn: 15169,
    handle: "GOGL",
  },
  {
    name: "ripe",
    origin: "https://rdap.db.ripe.net",
    base: "",
    region: "Europe, the Middle East and Central Asia",
    ip: "193.0.0.1",
    asn: 3333,
    handle: "RIPE-NCC-HM-MNT",
  },
  {
    name: "apnic",
    origin: "https://rdap.apnic.net",
    base: "",
    region: "Asia and the Pacific",
    ip: "1.1.1.1",
    asn: 4608,
    handle: "IRT-APNIC-IP",
  },
  {
    name: "lacnic",
    origin: "https://rdap.lacnic.net",
    base: "/rdap",
    region: "Latin America and the Caribbean",
    ip: "200.3.14.10",
    asn: 28001,
    handle: "AR-CLNI-LACNIC",
  },
  {
    name: "afrinic",
    origin: "https://rdap.afrinic.net",
    base: "/rdap",
    region: "Africa",
    ip: "196.216.2.1",
    asn: 37100,
    handle: "AFRINIC-NET-ADMIN",
  },
];

const notFound: NoResultRule = {
  when: ({ response }) => response.status === 404,
};
const where = (registry: Registry) =>
  `${registry.name.toUpperCase()}, which holds ${registry.region}`;
const redirectNote =
  "A query for what another registry holds is answered with a redirect to it, which duang does not follow, so it is rejected: use the operation of that registry (`bootstrap-ipv4`, `bootstrap-ipv6` and `bootstrap-asn` say which holds what).";

const address = {
  type: "string",
  pattern: "^(?:[0-9]{1,3}(?:\\.[0-9]{1,3}){3}|[0-9A-Fa-f:]{2,45})$",
} as const;

function operations(registry: Registry): OperationDefinition[] {
  const common = {
    effect: "read",
    anonymous: true,
    failure: redirected,
    noResult: notFound,
    output: rdapObject,
  } as const;
  return [
    {
      ...common,
      name: `ip-${registry.name}`,
      meta: {
        summary:
          `Who holds an IP address that ${registry.name.toUpperCase()} was given: the network, its holder and its contacts.`.slice(
            0,
            140,
          ),
        description: `Asks ${where(registry)}, for an IPv4 or IPv6 address (no mask) and returns the network that contains it: its \`handle\`, \`startAddress\` and \`endAddress\`, \`name\`, \`country\`, \`type\` (such as \`DIRECT ALLOCATION\`), \`events\` (registration and last change) and \`entities\`, the organisations and people that hold it and answer for abuse. An address that is not in the registry's records is not an error: the call ends with no result.`,
        notes: [redirectNote],
      },
      examples: [{ input: { path: { ip: registry.ip } } }],
      input: parameters({ path: { ip: address } }),
      request: {
        baseUrl: registry.origin,
        method: "GET",
        path: `${registry.base}/ip/{ip}`,
      },
    },
    {
      ...common,
      name: `autnum-${registry.name}`,
      meta: {
        summary:
          `Who holds an AS number that ${registry.name.toUpperCase()} was given: its name, holder and contacts.`.slice(
            0,
            140,
          ),
        description: `Asks ${where(registry)}, for an autonomous system number (\`15169\`, without \`AS\`) and returns it: its \`handle\`, \`startAutnum\` and \`endAutnum\`, \`name\`, \`country\`, \`events\` and \`entities\`, the organisations and people that hold it. An AS number that is not in the registry's records is not an error: the call ends with no result.`,
        notes: [redirectNote],
      },
      examples: [{ input: { path: { asn: registry.asn } } }],
      input: parameters({
        path: { asn: { type: "integer", minimum: 1, maximum: 4294967295 } },
      }),
      request: {
        baseUrl: registry.origin,
        method: "GET",
        path: `${registry.base}/autnum/{asn}`,
      },
    },
    {
      ...common,
      name: `entity-${registry.name}`,
      meta: {
        summary:
          `An organisation or contact in ${registry.name.toUpperCase()}'s records, by its handle.`.slice(
            0,
            140,
          ),
        description: `Asks ${where(registry)}, for an organisation or a person by its handle (the \`handle\` of an entity in an \`ip\` or \`autnum\` answer) and returns it: its name, \`roles\`, \`vcardArray\` (address and contact, as far as the registry shows them) and, for an organisation, the networks and AS numbers it holds. A handle that is not in the registry's records is not an error: the call ends with no result.`,
        notes: [redirectNote],
      },
      examples: [{ input: { path: { handle: registry.handle } } }],
      input: parameters({
        path: {
          handle: { type: "string", pattern: "^[A-Za-z0-9._-]{1,100}$" },
        },
      }),
      request: {
        baseUrl: registry.origin,
        method: "GET",
        path: `${registry.base}/entity/{handle}`,
      },
    },
  ];
}

const IANA = "https://data.iana.org";

const bootstrap = (
  name: string,
  file: string,
  summary: string,
  what: string,
): OperationDefinition => ({
  name,
  meta: {
    summary,
    description: `Returns IANA's table of ${what}: \`services\`, a list of pairs, whose first element is the entries (${name === "bootstrap-dns" ? "top-level domains" : name === "bootstrap-asn" ? "AS number ranges, such as `1-1876`" : "address blocks, such as `1.0.0.0/8`"}) and whose second is the addresses of the RDAP servers that answer for them. It is how to find which registry to ask.`,
  },
  examples: [{ input: {} }],
  effect: "read",
  anonymous: true,
  input: { type: "object", properties: {}, additionalProperties: false },
  output: {
    type: "object",
    properties: { services: { type: "array" } },
    required: ["services"],
  },
  request: { baseUrl: IANA, method: "GET", path: `/rdap/${file}.json` },
});

export const numbers: readonly OperationDefinition[] = [
  ...REGISTRIES.flatMap(operations),
  bootstrap(
    "bootstrap-dns",
    "dns",
    "Which RDAP server answers for each top-level domain.",
    "the RDAP servers for every top-level domain (about 1,200 of them)",
  ),
  bootstrap(
    "bootstrap-ipv4",
    "ipv4",
    "Which registry holds each block of IPv4 addresses.",
    "the registries that hold each block of IPv4 addresses",
  ),
  bootstrap(
    "bootstrap-ipv6",
    "ipv6",
    "Which registry holds each block of IPv6 addresses.",
    "the registries that hold each block of IPv6 addresses",
  ),
  bootstrap(
    "bootstrap-asn",
    "asn",
    "Which registry holds each range of AS numbers.",
    "the registries that hold each range of AS numbers",
  ),
];

export const ORIGINS = [...REGISTRIES.map((registry) => registry.origin), IANA];
