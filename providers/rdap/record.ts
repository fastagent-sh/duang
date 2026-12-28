// Records real RDAP responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/rdap/record.ts
//
// Nothing here needs a key, an account or a cost: RDAP is public by design. The responses are of
// what the registries have now, so a recording is of one day, and a list is cut to its first few
// entries (the fixture says how long each was). Request headers are not recorded, and of the
// response headers only the content type is.
//
// Verisign closes the connection after its 404 for a domain that is not registered, without saying
// how long the answer is. Node's fetch reads that 404 on a connection that has not been used, and
// fails on one that has, so the miss is recorded first.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const VERISIGN = "https://rdap.verisign.com";
const PIR = "https://rdap.publicinterestregistry.org";
const KEPT_ENTRIES = 3;
const KEPT_FIELDS = 12;
const KEPT_ROW = 12;

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly input: Record<string, unknown>;
  readonly url: string;
  readonly method?: "POST";
  readonly body?: unknown;
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what RDAP accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "domain-com-no-result",
    operation: "domain-com-net",
    input: { name: "zzqxjkv9nonexist123.com" },
    url: `${VERISIGN}/com/v1/domain/zzqxjkv9nonexist123.com`,
  },
  {
    name: "domain-com",
    operation: "domain-com-net",
    input: { name: "example.com" },
    url: `${VERISIGN}/com/v1/domain/example.com`,
  },
  {
    name: "domain-net",
    operation: "domain-com-net",
    input: { name: "example.net" },
    url: `${VERISIGN}/net/v1/domain/example.net`,
  },
  {
    name: "domain-org",
    operation: "domain-org",
    input: { name: "wikipedia.org" },
    url: `${PIR}/rdap/domain/wikipedia.org`,
  },
  {
    name: "domain-org-no-result",
    operation: "domain-org",
    input: { name: "zzqxjkv9nonexist123.org" },
    url: `${PIR}/rdap/domain/zzqxjkv9nonexist123.org`,
  },
  {
    name: "domain-club",
    operation: "domain-club",
    input: { name: "nic.club" },
    url: "https://rdap.nic.club/domain/nic.club",
  },
  {
    name: "domain-uk",
    operation: "domain-uk",
    input: { name: "nominet.uk" },
    url: "https://rdap.nominet.uk/uk/domain/nominet.uk",
  },
  {
    name: "domain-nl",
    operation: "domain-nl",
    input: { name: "sidn.nl" },
    url: "https://rdap.sidn.nl/domain/sidn.nl",
  },
  {
    name: "domain-google-registry",
    operation: "domain-google-registry",
    input: { name: "google.app" },
    url: "https://pubapi.registry.google/rdap/domain/google.app",
  },
  {
    name: "domain-identity-digital",
    operation: "domain-identity-digital",
    input: { name: "nic.info" },
    url: "https://rdap.identitydigital.services/rdap/domain/nic.info",
  },
  {
    name: "domain-nl-no-result",
    operation: "domain-nl",
    input: { name: "zzqxjkv9nonexist123.nl" },
    url: "https://rdap.sidn.nl/domain/zzqxjkv9nonexist123.nl",
  },
  {
    name: "ip-arin",
    operation: "ip-arin",
    input: { ip: "8.8.8.8" },
    url: "https://rdap.arin.net/registry/ip/8.8.8.8",
  },
  {
    name: "ip-arin-other-registry",
    operation: "ip-arin",
    input: { ip: "1.1.1.1" },
    url: "https://rdap.arin.net/registry/ip/1.1.1.1",
  },
  {
    name: "ip-ripe",
    operation: "ip-ripe",
    input: { ip: "193.0.0.1" },
    url: "https://rdap.db.ripe.net/ip/193.0.0.1",
  },
  {
    name: "ip-apnic",
    operation: "ip-apnic",
    input: { ip: "1.1.1.1" },
    url: "https://rdap.apnic.net/ip/1.1.1.1",
  },
  {
    name: "autnum-ripe",
    operation: "autnum-ripe",
    input: { asn: 3333 },
    url: "https://rdap.db.ripe.net/autnum/3333",
  },
  {
    name: "autnum-arin-no-result",
    operation: "autnum-arin",
    input: { asn: 99999999 },
    url: "https://rdap.arin.net/registry/autnum/99999999",
  },
  {
    name: "entity-ripe",
    operation: "entity-ripe",
    input: { handle: "RIPE-NCC-HM-MNT" },
    url: "https://rdap.db.ripe.net/entity/RIPE-NCC-HM-MNT",
  },
  {
    name: "bootstrap-asn",
    operation: "bootstrap-asn",
    input: {},
    url: "https://data.iana.org/rdap/asn.json",
  },
];

/** Every list cut to its first entries, and every object of many fields to its first, at any depth. */
function cut(value: unknown): unknown {
  // A short row of plain values is one record (a candle, a price level), not a list to shorten.
  if (
    Array.isArray(value) &&
    value.length <= KEPT_ROW &&
    value.every((entry) => typeof entry !== "object" || entry === null)
  )
    return value;
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      // What an RDAP answer says it is (`objectClassName`) comes first, so that it is never cut.
      Object.entries(value)
        .sort(
          ([a], [b]) =>
            Number(b === "objectClassName") - Number(a === "objectClassName"),
        )
        .slice(0, KEPT_FIELDS)
        .map(([name, entry]) => [name, cut(entry)]),
    );
  return value;
}

async function record(recording: Recording) {
  const response = await fetch(recording.url, {
    method: recording.method ?? "GET",
    headers: {
      accept: "application/rdap+json",
      ...(recording.body === undefined
        ? {}
        : { "content-type": "application/json" }),
    },
    ...(recording.body === undefined
      ? {}
      : { body: JSON.stringify(recording.body) }),
    redirect: "manual",
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  const entries: [string, unknown][] =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? Object.entries(body)
      : [];
  // How long each cut list was, so that what a request returned is not lost with the entries.
  const lengths = Object.fromEntries([
    ...(Array.isArray(body) && body.length > KEPT_ENTRIES
      ? [["(body)", body.length]]
      : []),
    ...entries.flatMap(([name, value]) =>
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  ]);
  return {
    operation: `rdap/${recording.operation}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: recording.input,
    request: {
      method: recording.method ?? "GET",
      url: recording.url,
      ...(recording.body === undefined ? {} : { body: recording.body }),
    },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  const fixture = await record(recording);
  if (fixture.response.status >= 500) {
    console.error(
      `${recording.name}: RDAP answered ${fixture.response.status}; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

const directory = new URL("./fixtures/", import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [name, fixture] of fixtures)
  writeFileSync(
    new URL(`${name}.json`, directory),
    `${JSON.stringify(fixture, null, 2)}\n`,
  );

for (const [name, fixture] of fixtures)
  console.log(`${name}: status ${fixture.response.status}`);

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
