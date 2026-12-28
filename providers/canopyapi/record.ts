// Records real Canopy API responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/canopyapi/record.ts
//   CANOPY_API_KEY=... bun providers/canopyapi/record.ts
//
// Without a key only the HTTP 401 invalid-key response is recorded, which costs nothing (Canopy
// echoes the rejected key in its 401 error message, so the dummy invalid key is replaced with
// `[REDACTED]` before writing). With `CANOPY_API_KEY` set (Canopy includes 100 free requests/month
// on pay-as-you-go), the script also records live product, product-not-found (HTTP 404 code 7002),
// search, deals, and autocomplete responses, refusing to write any fixture containing the real key.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const real = process.env.CANOPY_API_KEY;
const ORIGIN = "https://rest.canopyapi.co";
const DIRECTORY = new URL("./fixtures/", import.meta.url);
const INVALID_KEY = "0123456789abcdef0123456789abcdef";
const KEPT_ENTRIES = 3;

interface Recording {
  readonly name: string;
  readonly path: string;
  readonly query: Readonly<Record<string, string>>;
  readonly key: "invalid" | "real";
  readonly allowStatus: readonly number[];
}

function cut(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "string") {
    return value.replaceAll(INVALID_KEY, "[REDACTED]");
  }
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, cut(v)]),
    );
  }
  return value;
}

function lengths(body: unknown): Record<string, number> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(body as Record<string, unknown>).flatMap(([name, value]) =>
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  );
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "product-invalid-key",
    path: "/api/amazon/product",
    query: { asin: "B073JYC4XM", domain: "US" },
    key: "invalid",
    allowStatus: [401],
  },
  ...(real === undefined
    ? []
    : [
        {
          name: "product",
          path: "/api/amazon/product",
          query: { asin: "B073JYC4XM", domain: "US" },
          key: "real" as const,
          allowStatus: [200],
        },
        {
          name: "product-not-found",
          path: "/api/amazon/product",
          query: { asin: "B0ZZZZZZZZ", domain: "US" },
          key: "real" as const,
          allowStatus: [404],
        },
        {
          name: "search",
          path: "/api/amazon/search",
          query: { searchTerm: "wireless earbuds", domain: "US" },
          key: "real" as const,
          allowStatus: [200],
        },
        {
          name: "deals",
          path: "/api/amazon/deals",
          query: { domain: "US" },
          key: "real" as const,
          allowStatus: [200],
        },
        {
          name: "autocomplete",
          path: "/api/amazon/autocomplete",
          query: { searchTerm: "wireless", domain: "US" },
          key: "real" as const,
          allowStatus: [200],
        },
      ]),
];

const files: [string, string][] = [];
for (const recording of RECORDINGS) {
  const secret = recording.key === "real" ? (real as string) : INVALID_KEY;
  const query = new URLSearchParams(recording.query);
  const url = `${ORIGIN}${recording.path}?${query}`;
  const response = await fetch(url, {
    headers: { accept: "application/json", "API-KEY": secret },
    redirect: "manual",
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  if (!recording.allowStatus.includes(response.status)) {
    console.error(
      `${recording.name}: canopyapi answered ${response.status}; nothing was written.`,
    );
    process.exit(1);
  }
  const content = `${JSON.stringify(
    {
      operation: `GET rest.canopyapi.co${recording.path}`,
      recorded_at: new Date().toISOString(),
      cut_from: lengths(body),
      input: { query: recording.query },
      request: { method: "GET", url },
      response: {
        status: response.status,
        headers: {
          "content-type": response.headers.get("content-type") ?? "",
        },
        body: cut(body),
      },
    },
    null,
    2,
  )}\n`;
  if (
    (real !== undefined && content.includes(real)) ||
    content.includes(INVALID_KEY)
  ) {
    console.error("A key appears in a response; nothing was written.");
    process.exit(1);
  }
  files.push([recording.name, content]);
  console.log(`${recording.name}: status ${response.status}`);
}

mkdirSync(DIRECTORY, { recursive: true });
for (const [name, content] of files) {
  writeFileSync(new URL(`${name}.json`, DIRECTORY), content);
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
