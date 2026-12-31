// Records real Cloudflare DNS responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/cloudflare-dns/record.ts
//
// Nothing here needs a key, an account or a cost: 1.1.1.1 answers anyone. The responses are of
// what the DNS has now, so a recording is of one day. Request headers are not recorded, and of the
// response headers only the content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const DOH = "https://cloudflare-dns.com";
const KEPT_ENTRIES = 3;
const KEPT_FIELDS = 12;

interface Recording {
  readonly name: string;
  readonly input: Record<string, unknown>;
  readonly url: string;
  readonly method?: "POST";
  readonly body?: unknown;
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what Cloudflare DNS accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "resolve",
    input: { name: "example.com", type: "A" },
    url: `${DOH}/dns-query?name=example.com&type=A`,
  },
  {
    name: "resolve-tlsa",
    input: { name: "_25._tcp.mail.sys4.de", type: "TLSA" },
    url: `${DOH}/dns-query?name=_25._tcp.mail.sys4.de&type=TLSA`,
  },
  {
    name: "resolve-mx",
    input: { name: "gmail.com", type: "MX" },
    url: `${DOH}/dns-query?name=gmail.com&type=MX`,
  },
  {
    name: "resolve-txt",
    input: { name: "example.com", type: "TXT" },
    url: `${DOH}/dns-query?name=example.com&type=TXT`,
  },
  {
    name: "resolve-nxdomain",
    input: { name: "zzqxjkv9nonexist.example.com", type: "A" },
    url: `${DOH}/dns-query?name=zzqxjkv9nonexist.example.com&type=A`,
  },
  {
    name: "resolve-no-records",
    input: { name: "example.com", type: "SRV" },
    url: `${DOH}/dns-query?name=example.com&type=SRV`,
  },
  {
    name: "resolve-dnssec-failed",
    input: { name: "bad.dnssec-failed.org", type: "A" },
    url: `${DOH}/dns-query?name=bad.dnssec-failed.org&type=A`,
  },
];

/** Every list cut to its first entries, and every object of many fields to its first, at any depth. */
function cut(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value)
        .slice(0, KEPT_FIELDS)
        .map(([name, entry]) => [name, cut(entry)]),
    );
  return value;
}

async function record(recording: Recording) {
  const response = await fetch(recording.url, {
    method: recording.method ?? "GET",
    headers: {
      accept: "application/dns-json",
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
  const url = new URL(recording.url);
  return {
    operation: `${recording.method ?? "GET"} ${url.host}${url.pathname}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: { query: recording.input },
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
      `${recording.name}: Cloudflare DNS answered ${fixture.response.status}; nothing was written.`,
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
