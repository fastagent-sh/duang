// Writes the registries of providers/rdap that are not written by hand, from the bootstrap files
// that IANA publishes for RDAP.
//
//   node providers/rdap/generate.ts && bunx biome check --write providers/rdap
//
// RDAP has no one address: each registry answers for its own domains, and IANA's bootstrap files
// (https://data.iana.org/rdap/) say which. `rdap.org` finds the registry by redirecting to it, and
// duang does not follow redirects, so each registry is its own address and its own operation.
// This reads `dns.json` (which top-level domains each server serves), and sends nothing to any
// registry.
//
// What is written, in generated/domains.ts, is data: for each server, where it is, which top-level
// domains it serves and what its operation is called. `shared.ts` turns it into operations.
//
// There is an operation for:
// - each server that serves two or more top-level domains (they are named after its operator);
// - each server of one top-level domain that is on `POPULAR`, which is named after the domain.
// The 500-odd other servers each serve one small or new top-level domain, and are not listed:
// `bootstrap-dns` gives the whole table, and a team that needs one more adds it to `POPULAR`.
// The servers that provider.ts has by hand (`.com`, `.net`, `.org`) are not repeated.
import { mkdirSync, writeFileSync } from "node:fs";

const DNS = "https://data.iana.org/rdap/dns.json";

/** The top-level domains that are worth an operation of their own, though their server serves only them. */
const POPULAR = new Set([
  "biz",
  "uk",
  "fr",
  "nl",
  "kr",
  "br",
  "in",
  "au",
  "ca",
  "tv",
  "cc",
  "xyz",
  "top",
  "club",
  "blog",
  "cloud",
  "gov",
  "int",
  "no",
  "pl",
  "tw",
  "sg",
  "name",
  "tel",
  "jobs",
  "museum",
  "cat",
  "xxx",
  "fm",
  "id",
  "th",
  "ua",
  "fi",
  "cz",
  "is",
]);

/** The servers that provider.ts has by hand, by what they are served at. */
const BY_HAND = new Set([
  "https://rdap.verisign.com/com/v1/",
  "https://rdap.verisign.com/net/v1/",
  "https://rdap.publicinterestregistry.org/rdap/",
]);

interface Service {
  readonly tlds: string[];
  readonly url: string;
}

const response = await fetch(DNS);
if (!response.ok) throw new Error(`${DNS}: ${response.status}`);
const bootstrap = (await response.json()) as {
  services: [string[], string[]][];
};

const services: Service[] = bootstrap.services.map(([tlds, urls]) => ({
  tlds,
  // A server can be at more than one address, and the first is the one that IANA lists first.
  url: (urls.find((url) => url.startsWith("https://")) ?? urls[0]) as string,
}));

/** Names for servers whose address does not make a good one. */
const NAMED: Readonly<Record<string, string>> = {
  "pubapi.registry.google": "google-registry",
  "rdap.identitydigital.services": "identity-digital",
  "rdap.gmoregistry.net": "gmo-registry",
  "rdap.nic.or.kr": "kr",
  "rdap.thains.co.th": "th",
  "rdap.gtlds.nic.br": "br-gtlds",
  "rdap.ngtld.cn": "ngtld-cn",
  "restwhois.ngtld.cn": "ngtld-cn-idn",
  "rdap.teleinfo.cn": "teleinfo-cn",
  "rdap.ryce-rsp.com": "ryce",
  "rdap.bhregistry.bh": "bh",
};

/** The words of a server's address that name its operator: `rdap.nominet.uk` is `nominet`. */
function operator(url: string): string {
  const named = NAMED[new URL(url).hostname];
  if (named !== undefined) return named;
  const host = new URL(url).hostname
    .replace(
      /^(www|rdap|rdap-pub|pubapi|tld-rdap|ccrdap|restwhois|whois|nic)\./,
      "",
    )
    .replace(/^(rdap|whois|nic)\./, "");
  const labels = host.split(".");
  // Without the top-level domain and a common second level (`co.uk`).
  const core = labels.length > 1 ? labels.slice(0, -1) : labels;
  return core
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/^-+|-+$/g, "");
}

interface Written {
  readonly name: string;
  readonly origin: string;
  /** Where the domain lookup is, under the origin. */
  readonly path: string;
  readonly tlds: readonly string[];
}

const written: Written[] = [];
const taken = new Set<string>();
const skipped: { url: string; tlds: string[]; reason: string }[] = [];

for (const service of services) {
  if (BY_HAND.has(service.url)) {
    skipped.push({
      ...service,
      reason: "it is written by hand in provider.ts",
    });
    continue;
  }
  const multiple = service.tlds.length >= 2;
  const popular =
    service.tlds.length === 1 && POPULAR.has(service.tlds[0] as string);
  if (!multiple && !popular) {
    skipped.push({
      ...service,
      reason: "it serves one top-level domain that is not on POPULAR",
    });
    continue;
  }
  const url = new URL(service.url);
  const base = url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`;
  let name = multiple
    ? `domain-${operator(service.url)}`
    : `domain-${service.tlds[0]}`;
  if (taken.has(name))
    name = `${name}-${(service.tlds[0] as string).slice(0, 12)}`;
  if (taken.has(name)) throw new Error(`The name ${name} is taken`);
  taken.add(name);
  written.push({
    name,
    origin: url.origin,
    path: `${base}domain/{name}`,
    tlds: [...service.tlds].sort(),
  });
}

const directory = new URL("./generated/", import.meta.url);
mkdirSync(directory, { recursive: true });
const HEADER = `// Generated by providers/rdap/generate.ts from ${DNS}. Do not edit.\n`;
writeFileSync(
  new URL("domains.ts", directory),
  `${HEADER}import type { Registry } from "../shared";\n\nexport const domains: readonly Registry[] = ${JSON.stringify(written)};\n`,
);
const notListed = skipped.filter((one) => one.reason.includes("POPULAR"));
writeFileSync(
  new URL("skipped.ts", directory),
  `${HEADER}\n/** What has no operation of its own: servers of one top-level domain that is not on \`POPULAR\`. */\nexport const notListed = ${JSON.stringify(
    {
      servers: notListed.length,
      tlds: notListed.reduce((n, one) => n + one.tlds.length, 0),
    },
  )} as const;\n`,
);
const covered = written.reduce((n, one) => n + one.tlds.length, 0);
console.log(
  `${written.length} operations for ${covered} top-level domains of ${bootstrap.services.reduce((n, s) => n + s[0].length, 0)}; ${skipped.length} servers have none`,
);
