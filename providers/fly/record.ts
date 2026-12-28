// Records real Fly.io Machines API responses as fixtures, for the replay check in
// packages/server/test.
//
//   FLY_API_TOKEN="$(fly tokens create readonly -o <org>)" FLY_ORG=<org> FLY_APP=<app> bun providers/fly/record.ts
//
// FLY_APP is an app of FLY_ORG that has at least one Machine; only its reads are recorded. The
// token is read from the environment, is never written anywhere, and the run refuses to write a
// fixture that contains it. Reading costs nothing. Request headers are not recorded, and of the
// response headers only the content type is. A list is cut to its first few entries (the fixture
// says how long it was), and a Machine's `config` and `events`, which hold the app's environment
// and image, are left out: check what is kept before committing it.
//
// Changing things is recorded only with FLY_RECORD_WRITES=1 and an organization token (`fly tokens
// create org -o <org>`), and never on FLY_APP: the run makes an app of its own, `duang-rec-<time>`,
// puts a Machine, a volume, an address and a hostname in it, records each change and the reads
// that follow, and destroys the app at the end, whatever happens. A Machine runs for about a
// minute and a volume lives for seconds, so the run costs a fraction of a cent. If it is killed
// before the end, destroy the app it printed: `fly apps destroy <name>`. With writes, FLY_APP is
// not used and every read is of that app. The Managed Postgres changes cost real money and are
// not recorded, nor are the changes whose effect cannot be undone or depends on the app, such as
// signalling or suspending a Machine.
//
// A step that Fly.io does not answer as the definition expects is reported and left out, and the
// run ends with an error, so what was recorded is only ever what answered as expected.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const BASE = "https://api.machines.dev/v1";
const KEPT_ENTRIES = 3;
// What a Machine's configuration says about an app is not the recording's to keep, and a lease's
// nonce and a token's owner are the account's.
const DROPPED = new Set([
  "config",
  "events",
  "checks",
  "private_ip",
  "nonce",
  "user",
  "token_id",
]);

const token = process.env.FLY_API_TOKEN;
const org = process.env.FLY_ORG;
const existingApp = process.env.FLY_APP;
const writes = process.env.FLY_RECORD_WRITES === "1";
const region = process.env.FLY_REGION ?? "ord";
if (
  token === undefined ||
  token.length < 16 ||
  !org ||
  (!writes && !existingApp)
) {
  console.error(
    "Set FLY_API_TOKEN to a token from `fly tokens create`, FLY_ORG to its organization and FLY_APP to an app with a Machine (not needed with FLY_RECORD_WRITES=1).",
  );
  process.exit(1);
}
const INVALID = "FlyV1 fm2_a-token-fly-never-issued-0000";

type Query = Record<string, string | number | boolean>;
interface Request {
  readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly path: string;
  readonly query?: Query;
  /** The body sent, which is the input without what goes in the path, the query and the headers. */
  readonly body?: Record<string, unknown>;
}

const urlOf = ({ path, query }: Request) => {
  const text = Object.entries(query ?? {})
    .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`)
    .join("&");
  return `${BASE}${path}${text === "" ? "" : `?${text}`}`;
};

function kept(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(kept);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([name]) => !DROPPED.has(name))
      .map(([name, inner]) => [
        name,
        Array.isArray(inner) ? inner.slice(0, KEPT_ENTRIES).map(kept) : inner,
      ]),
  );
}

function lengthsOf(value: unknown): Record<string, number> {
  if (Array.isArray(value))
    return value.length > KEPT_ENTRIES ? { "": value.length } : {};
  if (typeof value !== "object" || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, inner]) =>
      Array.isArray(inner) && inner.length > KEPT_ENTRIES
        ? [[name, inner.length]]
        : [],
    ),
  );
}

interface Fixture {
  readonly operation: string;
  readonly recorded_at: string;
  readonly cut_from: Record<string, number>;
  readonly input: Record<string, unknown>;
  readonly request: { method: string; url: string; body?: unknown };
  readonly response: {
    status: number;
    headers: Record<string, string>;
    body: unknown;
  };
}
const fixtures = new Map<string, Fixture>();
const missed: string[] = [];

/**
 * Sends one request and keeps its fixture if Fly.io answered with an expected status. Returns what
 * it answered with, whole, so that a later step can use an id from it.
 */
async function step(
  name: string,
  operation: string,
  input: Record<string, unknown>,
  request: Request,
  expected: number | readonly number[],
  as: "real" | "invalid" = "real",
): Promise<unknown> {
  const url = urlOf(request);
  const response = await fetch(url, {
    method: request.method,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${as === "real" ? token : INVALID}`,
      ...(request.body === undefined
        ? {}
        : { "content-type": "application/json" }),
    },
    ...(request.body === undefined
      ? {}
      : { body: JSON.stringify(request.body) }),
    redirect: "manual",
  });
  const text = await response.text();
  // No content is recorded as none, which is how duang reads it.
  let body: unknown;
  try {
    body = text === "" ? null : JSON.parse(text);
  } catch {
    body = text;
  }
  const accepted = typeof expected === "number" ? [expected] : expected;
  if (!accepted.includes(response.status)) {
    missed.push(name);
    console.error(
      `${name}: Fly.io answered ${response.status}, not ${accepted.join(" or ")}; left out.`,
    );
    return undefined;
  }
  fixtures.set(name, {
    operation: `fly/${operation}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengthsOf(body),
    input,
    request: {
      method: request.method,
      url,
      ...(request.body === undefined ? {} : { body: request.body }),
    },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: kept(body),
    },
  });
  return body ?? {};
}

const field = (value: unknown, name: string): string | undefined => {
  if (typeof value !== "object" || value === null) return undefined;
  const found = (value as Record<string, unknown>)[name];
  return typeof found === "string" ? found : undefined;
};
const first = (value: unknown): unknown =>
  Array.isArray(value) ? value[0] : undefined;

const app = (name: string) => `/apps/${encodeURIComponent(name)}`;
const machinePath = (a: string, id: string) =>
  `${app(a)}/machines/${encodeURIComponent(id)}`;

/** The reads of an organization and of the platform, which do not depend on an app. */
async function organizationReads() {
  const org_slug = org as string;
  await step(
    "apps",
    "apps",
    { org_slug },
    { method: "GET", path: "/apps", query: { org_slug } },
    200,
  );
  await step(
    "apps-invalid-token",
    "apps",
    { org_slug },
    { method: "GET", path: "/apps", query: { org_slug } },
    401,
    "invalid",
  );
  await step(
    "apps-page",
    "apps",
    { org_slug, limit: 2 },
    { method: "GET", path: "/apps", query: { org_slug, limit: 2 } },
    200,
  );
  await step(
    "regions",
    "regions",
    {},
    { method: "GET", path: "/platform/regions" },
    200,
  );
  await step(
    "placements",
    "placements",
    { org_slug, count: 1, region },
    {
      method: "POST",
      path: "/platform/placements",
      body: { org_slug, count: 1, region },
    },
    200,
  );
  await step(
    "org-machines",
    "org-machines",
    { org_slug, summary: true, limit: 3 },
    {
      method: "GET",
      path: `/orgs/${encodeURIComponent(org_slug)}/machines`,
      query: { summary: true, limit: 3 },
    },
    200,
  );
  await step(
    "org-volumes",
    "org-volumes",
    { org_slug, summary: true, limit: 3 },
    {
      method: "GET",
      path: `/orgs/${encodeURIComponent(org_slug)}/volumes`,
      query: { summary: true, limit: 3 },
    },
    200,
  );
  await step(
    "postgres-clusters",
    "postgres-clusters",
    { org_slug },
    { method: "GET", path: "/postgres", query: { org_slug } },
    200,
  );
  await step(
    "postgres-plans",
    "postgres-plans",
    { org_slug },
    { method: "GET", path: "/postgres/plans", query: { org_slug } },
    200,
  );
}

/** The reads of one app and of one of its Machines, if it has one. */
async function appReads(name: string, started: boolean) {
  await step(
    "app",
    "app",
    { app_name: name },
    { method: "GET", path: app(name) },
    200,
  );
  await step(
    "app-not-found",
    "app",
    { app_name: "duang-no-such-app-7391846205" },
    { method: "GET", path: app("duang-no-such-app-7391846205") },
    404,
  );
  const machines = await step(
    "machines",
    "machines",
    { app_name: name },
    { method: "GET", path: `${app(name)}/machines` },
    200,
  );
  await step(
    "machines-summary",
    "machines",
    { app_name: name, summary: true },
    {
      method: "GET",
      path: `${app(name)}/machines`,
      query: { summary: true },
    },
    200,
  );
  const id = field(first(machines), "id");
  if (id !== undefined) {
    const input = { app_name: name, machine_id: id };
    const path = machinePath(name, id);
    await step("machine", "machine", input, { method: "GET", path }, 200);
    await step(
      "machine-events",
      "machine-events",
      input,
      { method: "GET", path: `${path}/events` },
      200,
    );
    await step(
      "machine-versions",
      "machine-versions",
      input,
      { method: "GET", path: `${path}/versions` },
      200,
    );
    await step(
      "machine-metadata",
      "machine-metadata",
      input,
      { method: "GET", path: `${path}/metadata` },
      200,
    );
    if (started)
      await step(
        "machine-processes",
        "machine-processes",
        input,
        { method: "GET", path: `${path}/ps` },
        200,
      );
  }
  const input = { app_name: name };
  for (const [recorded, operation, path] of [
    ["volumes", "volumes", "volumes"],
    ["ip-assignments", "ip-assignments", "ip_assignments"],
    ["certificates", "certificates", "certificates"],
    ["secrets", "secrets", "secrets"],
    ["secret-keys", "secret-keys", "secretkeys"],
  ] as const)
    await step(
      recorded,
      operation,
      input,
      { method: "GET", path: `${app(name)}/${path}` },
      200,
    );
}

/** What a run that changes things does, in an app of its own. Returns the id of its Machine. */
async function changes(name: string) {
  const a = app(name);
  const config = {
    image: "flyio/hellofly:latest",
    guest: { cpu_kind: "shared", cpus: 1, memory_mb: 256 },
  };

  // An address, which is free for a shared one.
  const assigned = await step(
    "assign-ip",
    "assign-ip",
    { app_name: name, type: "shared_v4" },
    {
      method: "POST",
      path: `${a}/ip_assignments`,
      body: { type: "shared_v4" },
    },
    200,
  );
  const ip = field(assigned, "ip");

  // A volume, made and changed and destroyed.
  const volume = await step(
    "create-volume",
    "create-volume",
    { app_name: name, name: "data", region, size_gb: 1 },
    {
      method: "POST",
      path: `${a}/volumes`,
      body: { name: "data", region, size_gb: 1 },
    },
    200,
  );
  const volumeId = field(volume, "id");
  if (volumeId !== undefined) {
    const input = { app_name: name, volume_id: volumeId };
    const path = `${a}/volumes/${encodeURIComponent(volumeId)}`;
    await step("volume", "volume", input, { method: "GET", path }, 200);
    await step(
      "update-volume",
      "update-volume",
      { ...input, snapshot_retention: 5 },
      { method: "PUT", path, body: { snapshot_retention: 5 } },
      200,
    );
    await step(
      "extend-volume",
      "extend-volume",
      { ...input, size_gb: 2 },
      { method: "PUT", path: `${path}/extend`, body: { size_gb: 2 } },
      200,
    );
    await step(
      "create-volume-snapshot",
      "create-volume-snapshot",
      input,
      { method: "POST", path: `${path}/snapshots` },
      [200, 201, 202, 204],
    );
    await step(
      "volume-snapshots",
      "volume-snapshots",
      input,
      { method: "GET", path: `${path}/snapshots` },
      200,
    );
    await step(
      "delete-volume",
      "delete-volume",
      input,
      { method: "DELETE", path },
      200,
    );
  }

  // A hostname, asked for and removed. Nothing is issued: its DNS is not the app's.
  const hostname = `duang-recording-${Date.now()}.example.com`;
  const host = { app_name: name, hostname };
  const hostPath = `${a}/certificates/${encodeURIComponent(hostname)}`;
  await step(
    "create-acme-certificate",
    "create-acme-certificate",
    host,
    {
      method: "POST",
      path: `${a}/certificates/acme`,
      body: { hostname },
    },
    [200, 201],
  );
  await step(
    "certificate",
    "certificate",
    host,
    { method: "GET", path: hostPath },
    200,
  );
  await step(
    "check-certificate",
    "check-certificate",
    host,
    { method: "POST", path: `${hostPath}/check` },
    200,
  );
  await step(
    "delete-certificate",
    "delete-certificate",
    host,
    { method: "DELETE", path: hostPath },
    [200, 204],
  );

  // A Machine, which is started, changed and stopped.
  const created = await step(
    "create-machine",
    "create-machine",
    { app_name: name, region, config },
    { method: "POST", path: `${a}/machines`, body: { region, config } },
    200,
  );
  const id = field(created, "id");
  if (id === undefined) return;
  const input = { app_name: name, machine_id: id };
  const path = machinePath(name, id);
  await step(
    "wait-machine",
    "wait-machine",
    { ...input, state: "started", timeout: 25 },
    {
      method: "GET",
      path: `${path}/wait`,
      query: { timeout: 25, state: "started" },
    },
    200,
  );
  await appReads(name, true);
  const key = { ...input, key: "duang" };
  await step(
    "set-machine-metadata-value",
    "set-machine-metadata-value",
    { ...key, value: "recording" },
    {
      method: "POST",
      path: `${path}/metadata/duang`,
      body: { value: "recording" },
    },
    [200, 204],
  );
  await step(
    "machine-metadata-value",
    "machine-metadata-value",
    key,
    { method: "GET", path: `${path}/metadata/duang` },
    200,
  );
  await step(
    "update-machine-metadata",
    "update-machine-metadata",
    { ...input, metadata: { duang: "again", other: "x" } },
    {
      method: "PATCH",
      path: `${path}/metadata`,
      body: { metadata: { duang: "again", other: "x" } },
    },
    [200, 204],
  );
  await step(
    "delete-machine-metadata-value",
    "delete-machine-metadata-value",
    key,
    { method: "DELETE", path: `${path}/metadata/duang` },
    [200, 204],
  );
  // The lease is released at once and not recorded: releasing it sends its nonce in a header,
  // which the replay check does not allow a fixture's request to have.
  const lease = await step(
    "create-machine-lease",
    "create-machine-lease",
    { ...input, ttl: 30, description: "recording" },
    {
      method: "POST",
      path: `${path}/lease`,
      body: { ttl: 30, description: "recording" },
    },
    [200, 201],
  );
  await step(
    "machine-lease",
    "machine-lease",
    input,
    { method: "GET", path: `${path}/lease` },
    200,
  );
  // Fly.io's reference gives the lease flat; the older answers wrapped it in `data`.
  const nonce =
    field(lease, "nonce") ??
    field((lease as { data?: unknown })?.data, "nonce");
  if (nonce !== undefined)
    await fetch(`${BASE}${path}/lease`, {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${token}`,
        "fly-machine-lease-nonce": nonce,
      },
    });
  await step(
    "exec-machine",
    "exec-machine",
    { ...input, command: ["echo", "hello"], timeout: 10 },
    {
      method: "POST",
      path: `${path}/exec`,
      body: { command: ["echo", "hello"], timeout: 10 },
    },
    200,
  );
  await step(
    "cordon-machine",
    "cordon-machine",
    input,
    { method: "POST", path: `${path}/cordon` },
    200,
  );
  await step(
    "uncordon-machine",
    "uncordon-machine",
    input,
    { method: "POST", path: `${path}/uncordon` },
    200,
  );
  await step(
    "restart-machine",
    "restart-machine",
    { ...input, timeout: "10s" },
    { method: "POST", path: `${path}/restart`, query: { timeout: "10s" } },
    200,
  );
  const updated = {
    image: config.image,
    guest: config.guest,
    env: { DUANG_RECORDING: "1" },
  };
  await step(
    "update-machine",
    "update-machine",
    { ...input, config: updated },
    { method: "POST", path, body: { config: updated } },
    200,
  );
  await step(
    "stop-machine",
    "stop-machine",
    input,
    { method: "POST", path: `${path}/stop` },
    200,
  );
  await step(
    "wait-machine-stopped",
    "wait-machine",
    { ...input, state: "stopped", timeout: 25 },
    {
      method: "GET",
      path: `${path}/wait`,
      query: { timeout: 25, state: "stopped" },
    },
    200,
  );
  await step(
    "start-machine",
    "start-machine",
    input,
    { method: "POST", path: `${path}/start` },
    200,
  );
  await step(
    "stop-machine-again",
    "stop-machine",
    { ...input, signal: "SIGTERM", timeout: "10s" },
    {
      method: "POST",
      path: `${path}/stop`,
      body: { signal: "SIGTERM", timeout: "10s" },
    },
    200,
  );
  await step(
    "wait-machine-stopped-again",
    "wait-machine",
    { ...input, state: "stopped", timeout: 25 },
    {
      method: "GET",
      path: `${path}/wait`,
      query: { timeout: 25, state: "stopped" },
    },
    200,
  );
  await step(
    "destroy-machine",
    "destroy-machine",
    input,
    { method: "DELETE", path },
    200,
  );
  if (ip !== undefined)
    await step(
      "release-ip",
      "release-ip",
      { app_name: name, ip },
      {
        method: "DELETE",
        path: `${a}/ip_assignments/${encodeURIComponent(ip)}`,
      },
      [200, 204],
    );
}

await organizationReads();
if (!writes) {
  await appReads(existingApp as string, false);
} else {
  const name = `duang-rec-${Date.now()}`;
  console.log(
    `Recording in a new app, ${name}, which is destroyed at the end.`,
  );
  const made = await step(
    "create-app",
    "create-app",
    { name, org_slug: org },
    {
      method: "POST",
      path: "/apps",
      body: { name, org_slug: org },
    },
    [200, 201],
  );
  if (made === undefined) {
    console.error("The app was not made, so nothing else was tried.");
  } else {
    try {
      await changes(name);
    } finally {
      // Not recorded as a fixture unless it answered as the definition expects.
      await step(
        "delete-app",
        "delete-app",
        { app_name: name },
        { method: "DELETE", path: app(name) },
        [200, 202],
      );
    }
  }
}

const files = [...fixtures].map(
  ([name, fixture]) => [name, `${JSON.stringify(fixture, null, 2)}\n`] as const,
);
// The token's own parts are checked too: a macaroon is several, joined by commas.
const parts = token
  .replace(/^FlyV1\s+/, "")
  .split(",")
  .filter((part) => part.length >= 16);
if (files.some(([, content]) => parts.some((part) => content.includes(part)))) {
  console.error("The token appears in a response; nothing was written.");
  process.exit(1);
}

const directory = new URL("./fixtures/", import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [name, content] of files)
  writeFileSync(new URL(`${name}.json`, directory), content);

for (const [name, fixture] of fixtures)
  console.log(`${name}: status ${fixture.response.status}`);
if (missed.length > 0) {
  console.error(`Left out: ${missed.join(", ")}`);
  process.exit(1);
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
