// Records real Findymail responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/findymail/record.ts
//   FINDYMAIL_API_KEY=... bun providers/findymail/record.ts
//   FINDYMAIL_API_KEY=... bun providers/findymail/record.ts find-phone-no-result
//
// Names after the command limit the run to those recordings, so that one is recorded again
// without paying for the others.
//
// Without a key the run records what Findymail answers to a token it never issued (HTTP 401),
// which costs nothing, and skips the rest.
//
// Findymail refuses some countries (a 403 from Cloudflare, not from Findymail), and node's fetch
// does not use a proxy unless told to: run it with NODE_USE_ENV_PROXY=1 to go through the proxy
// set in HTTPS_PROXY.
//
// Costs a few credits of Findymail's trial: a finder credit for an address it finds, and a
// verifier credit for every verification.
// The key is read from the environment, is never written anywhere, and the run refuses to write a
// fixture that contains it. Request headers are not recorded, and of the response headers only the
// content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings, subject } from "../record";

const ORIGIN = "https://app.findymail.com/api";
const PATHS = {
  "find-email": "/search/name",
  "verify-email": "/verify",
  "find-phone": "/search/phone",
} as const;

const PERSON = subject("name");
const EMAIL = subject("email");

interface Recording {
  readonly name: string;
  readonly operation: keyof typeof PATHS;
  readonly input: Record<string, string>;
  /** The real key, or one that Findymail has never issued. */
  readonly key: "real" | "invalid";
}

// The inputs are written out here on purpose: the replay check compares the request with what the
// definition builds, so a definition that drifts from what Findymail accepted is caught. The
// person is a public one.
const RECORDINGS: readonly Recording[] = [
  {
    name: "find-email",
    operation: "find-email",
    input: { name: PERSON.value, domain: "reddit.com" },
    key: "real",
  },
  {
    name: "find-email-no-result",
    operation: "find-email",
    input: { name: "Zxqvbnm Kjhgfdsa", domain: "reddit.com" },
    key: "real",
  },
  {
    name: "find-email-invalid-key",
    operation: "find-email",
    input: { name: PERSON.value, domain: "reddit.com" },
    key: "invalid",
  },
  // The address that was found, and one that no one has.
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
  // A phone number found is not recorded: it would be a real person's number in the repository.
  // A profile that no one has is, and costs nothing, since Findymail charges only for a number.
  {
    name: "find-phone-no-result",
    operation: "find-phone",
    input: {
      linkedin_url: "https://www.linkedin.com/in/zxqvbnm-kjhgfdsa-0000",
    },
    key: "real",
  },
  // The same profile asked for by its username alone, which the documentation says is taken.
  {
    name: "find-phone-no-result-username",
    operation: "find-phone",
    input: { linkedin_url: "zxqvbnm-kjhgfdsa-0000" },
    key: "real",
  },
  {
    name: "find-phone-invalid-key",
    operation: "find-phone",
    input: { linkedin_url: "zxqvbnm-kjhgfdsa-0000" },
    key: "invalid",
  },
  {
    name: "verify-email-invalid-key",
    operation: "verify-email",
    input: { email: EMAIL.value },
    key: "invalid",
  },
];

const real = process.env.FINDYMAIL_API_KEY;
if (real !== undefined && real.length < 16) {
  console.error("FINDYMAIL_API_KEY is not a Findymail API token.");
  process.exit(1);
}
const INVALID = "invalid-token-that-findymail-never-issued-0000000";

async function record(recording: Recording) {
  const url = `${ORIGIN}${PATHS[recording.operation]}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      authorization: `Bearer ${recording.key === "real" ? (real as string) : INVALID}`,
    },
    body: JSON.stringify(recording.input),
    redirect: "manual",
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return {
    operation: `findymail/${recording.operation}`,
    recorded_at: new Date().toISOString(),
    input: recording.input,
    request: { method: "POST", url, body: recording.input },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body,
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
const only = process.argv.slice(2);
for (const recording of RECORDINGS) {
  if (only.length > 0 && !only.includes(recording.name)) continue;
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, FINDYMAIL_API_KEY is not set`);
    continue;
  }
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
      `Findymail answered ${fixture.response.status} to the real key; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

const files = [...fixtures].map(
  ([name, fixture]) => [name, `${JSON.stringify(fixture, null, 2)}\n`] as const,
);
if (real !== undefined && files.some(([, content]) => content.includes(real))) {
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
