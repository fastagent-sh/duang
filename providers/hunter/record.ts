// Records real Hunter responses as fixtures, for the replay check in packages/server/test.
//
//   HUNTER_API_KEY=... bun providers/hunter/record.ts
//
// Costs a few credits of Hunter's free allowance: it charges for an address it finds, and for a
// verification.
// The key is read from the environment, is never written anywhere, and the run refuses to write a
// fixture that contains it. The key is sent in a header, so it is in no recorded address. Request
// headers are not recorded, and of the response headers only the content type and the cost headers
// are. A list in a response is cut to its first entries (the fixture says how long it was).

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings, subject } from "../record";

const ORIGIN = "https://api.hunter.io/v2";
const PATHS = {
  "find-email": "/email-finder",
  "verify-email": "/email-verifier",
} as const;
const KEPT_ENTRIES = 2;
const KEPT_HEADERS = ["content-type", "x-credits-used", "x-credits-unit"];

const PERSON = subject("name");
const EMAIL = subject("email");

interface Recording {
  readonly name: string;
  readonly operation: keyof typeof PATHS;
  readonly input: Record<string, string>;
  /** The real key, or one that Hunter has never issued. */
  readonly key: "real" | "invalid";
}

// The inputs are written out here on purpose: the replay check compares the request with what the
// definition builds, so a definition that drifts from what Hunter accepted is caught. The person is
// the one in Hunter's own documentation, who is public.
const RECORDINGS: readonly Recording[] = [
  {
    name: "find-email",
    operation: "find-email",
    input: { domain: "reddit.com", full_name: PERSON.value },
    key: "real",
  },
  {
    name: "find-email-no-result",
    operation: "find-email",
    input: { domain: "reddit.com", full_name: "Zxqvbnm Kjhgfdsa" },
    key: "real",
  },
  {
    name: "find-email-invalid-key",
    operation: "find-email",
    input: { domain: "reddit.com", full_name: PERSON.value },
    key: "invalid",
  },
  // The address Findymail was asked about, and one that no one has.
  {
    name: "verify-email",
    operation: "verify-email",
    input: { email: EMAIL.value },
    key: "real",
  },
  {
    name: "verify-email-no-such-mailbox",
    operation: "verify-email",
    input: { email: "zxqvbnm.kjhgfdsa@reddit.com" },
    key: "real",
  },
  {
    name: "verify-email-invalid-key",
    operation: "verify-email",
    input: { email: EMAIL.value },
    key: "invalid",
  },
];

const real = process.env.HUNTER_API_KEY;
if (real === undefined || real.length < 16) {
  console.error("Set HUNTER_API_KEY to a Hunter API key.");
  process.exit(1);
}
const INVALID = "invalid-key-that-hunter-never-issued-0000000000";

function trimmed(value: unknown): unknown {
  return Array.isArray(value) ? value.slice(0, KEPT_ENTRIES) : value;
}

/** An object's lists cut short, one level down, since Hunter nests what it found under `data`. */
function cut(
  body: unknown,
  lengths: Record<string, number>,
  path = "",
): unknown {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return body;
  return Object.fromEntries(
    Object.entries(body).map(([name, value]) => {
      if (Array.isArray(value) && value.length > KEPT_ENTRIES)
        lengths[`${path}${name}`] = value.length;
      return [
        name,
        Array.isArray(value)
          ? trimmed(value)
          : cut(value, lengths, `${path}${name}.`),
      ];
    }),
  );
}

async function record(recording: Recording) {
  const url = `${ORIGIN}${PATHS[recording.operation]}?${new URLSearchParams(recording.input)}`;
  const response = await fetch(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      "x-api-key": recording.key === "real" ? real : INVALID,
    },
    redirect: "manual",
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  const lengths: Record<string, number> = {};
  return {
    operation: `hunter/${recording.operation}`,
    recorded_at: new Date().toISOString(),
    input: recording.input,
    request: { method: "GET", url },
    response: {
      status: response.status,
      headers: Object.fromEntries(
        KEPT_HEADERS.flatMap((name) => {
          const value = response.headers.get(name);
          return value === null ? [] : [[name, value]];
        }),
      ),
      body: cut(body, lengths),
    },
    cut_from: lengths,
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (
    recording.key === "real" &&
    ((JSON.stringify(recording.input).includes(PERSON.value) && !PERSON.real) ||
      (JSON.stringify(recording.input).includes(EMAIL.value) && !EMAIL.real))
  ) {
    console.log(`${recording.name}: skipped, no person is named to ask about`);
    continue;
  }
  const fixture = await record(recording);
  if (recording.key === "real" && fixture.response.status >= 400) {
    console.error(
      `Hunter answered ${fixture.response.status} to the real key; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

const files = [...fixtures].map(
  ([name, fixture]) => [name, `${JSON.stringify(fixture, null, 2)}\n`] as const,
);
if (files.some(([, content]) => content.includes(real))) {
  console.error("The key appears in a response; nothing was written.");
  process.exit(1);
}

const directory = new URL("./fixtures/", import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [name, content] of files)
  writeFileSync(new URL(`${name}.json`, directory), content);

for (const [name, fixture] of fixtures) {
  const body = fixture.response.body;
  const keys =
    typeof body === "object" && body !== null
      ? Object.keys(body).join(", ")
      : "";
  console.log(`${name}: status ${fixture.response.status}; ${keys}`);
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
