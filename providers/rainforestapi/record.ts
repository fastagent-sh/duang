// Records real Rainforest API responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/rainforestapi/record.ts
//   RAINFOREST_API_KEY=... bun providers/rainforestapi/record.ts
//
// Rainforest API answers its documented example queries with `api_key=demo` at no cost, so the core
// successes, a 200 product-not-found miss, and the 503 reviews incident are recorded without
// spending credits, alongside a 401 invalid-key response. With `RAINFOREST_API_KEY` set, the
// script also records a live `/categories` call (saving either `categories` on 200 or
// `categories-payment-required` on 402). Account-scoped credit balance fields inside
// `request_info` are stripped before writing, and any fixture containing a key is refused.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.rainforestapi.com";
const KEPT_ENTRIES = 3;
const DEMO_KEY = "demo";
const INVALID_KEY = "0123456789ABCDEF0123456789ABCDEF";
const realKey = process.env.RAINFOREST_API_KEY;

const ACCOUNT_INFO_FIELDS = new Set([
  "credits_used",
  "credits_remaining",
  "credits_reset_at",
  "credits_limit",
  "overage_used",
  "overage_limit",
  "overage_remaining",
  "topup_credits_remaining",
]);

interface Recording {
  readonly name: string;
  readonly path: "/request" | "/categories";
  readonly fixed?: Readonly<Record<string, string>>;
  readonly input: Readonly<Record<string, string | number | boolean>>;
  readonly key: "demo" | "invalid" | "real";
  readonly allowStatus?: readonly number[];
}

const requestOf = (
  name: string,
  type: string,
  input: Readonly<Record<string, string | number | boolean>>,
  options: {
    readonly key?: Recording["key"];
    readonly allowStatus?: readonly number[];
  } = {},
): Recording => ({
  name,
  path: "/request",
  fixed: { type },
  input,
  key: options.key ?? "demo",
  ...(options.allowStatus === undefined
    ? {}
    : { allowStatus: options.allowStatus }),
});

const RECORDINGS: readonly Recording[] = [
  requestOf(
    "product-invalid-key",
    "product",
    { amazon_domain: "amazon.com", asin: "B073JYC4XM" },
    { key: "invalid", allowStatus: [401] },
  ),
  requestOf("product", "product", {
    amazon_domain: "amazon.com",
    asin: "B073JYC4XM",
  }),
  requestOf("search", "search", {
    amazon_domain: "amazon.com",
    search_term: "memory cards",
  }),
  requestOf("search-sorted", "search", {
    amazon_domain: "amazon.com",
    search_term: "memory cards",
    sort_by: "price_high_to_low",
  }),
  requestOf("offers", "offers", {
    amazon_domain: "amazon.com",
    asin: "B073JYC4XM",
    offers_prime: true,
    offers_condition_new: true,
  }),
  requestOf("offers-not-found", "offers", {
    amazon_domain: "amazon.com",
    asin: "B073JYC4XM",
  }),
  requestOf("bestsellers", "bestsellers", {
    amazon_domain: "amazon.com",
    category_id: "bestsellers_appliances",
  }),
  requestOf("bestsellers-url", "bestsellers", {
    url: "https://www.amazon.com/Best-Sellers-Computers-Accessories-Memory-Cards/zgbs/pc/516866",
  }),
  requestOf("autocomplete", "autocomplete", {
    amazon_domain: "amazon.com",
    search_term: "memory cards",
  }),
  requestOf("stock-estimation", "stock_estimation", {
    amazon_domain: "amazon.com",
    asin: "B073JYC4XM",
  }),
  requestOf("asin-to-gtin", "asin_to_gtin", {
    amazon_domain: "amazon.com",
    asin: "B073JYC4XM",
  }),
  requestOf("also-bought", "also_bought", {
    amazon_domain: "amazon.com",
    asin: "B073JYC4XM",
  }),
  requestOf(
    "reviews-unavailable",
    "reviews",
    { amazon_domain: "amazon.com", asin: "B073JYC4XM" },
    { key: "demo", allowStatus: [503] },
  ),
  {
    name: "categories",
    path: "/categories",
    input: { domain: "amazon.com" },
    key: "real",
    allowStatus: [200, 402],
  },
];

function cut(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, cut(v)]),
    );
  }
  return value;
}

function sanitizeBody(body: unknown): unknown {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return body;
  }
  const obj = body as Record<string, unknown>;
  const requestInfo = obj.request_info;
  if (
    typeof requestInfo === "object" &&
    requestInfo !== null &&
    !Array.isArray(requestInfo)
  ) {
    const cleanedInfo = Object.fromEntries(
      Object.entries(requestInfo as Record<string, unknown>).filter(
        ([k]) => !ACCOUNT_INFO_FIELDS.has(k),
      ),
    );
    return cut({ ...obj, request_info: cleanedInfo });
  }
  return cut(obj);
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

const directory = new URL("./fixtures/", import.meta.url);
const files: [string, string][] = [];

for (const recording of RECORDINGS) {
  if (recording.key === "real" && realKey === undefined) {
    console.log(`${recording.name}: skipped, RAINFOREST_API_KEY is not set`);
    continue;
  }
  const secret =
    recording.key === "real"
      ? (realKey as string)
      : recording.key === "invalid"
        ? INVALID_KEY
        : DEMO_KEY;

  const query = new URLSearchParams({
    ...(recording.fixed ?? {}),
    ...Object.fromEntries(
      Object.entries(recording.input).map(([k, v]) => [k, String(v)]),
    ),
  });
  const sent = new URLSearchParams(query);
  sent.set("api_key", secret);

  const response = await fetch(`${ORIGIN}${recording.path}?${sent}`, {
    headers: { accept: "application/json" },
    redirect: "manual",
  });
  const text = await response.text();
  let rawBody: unknown;
  try {
    rawBody = JSON.parse(text);
  } catch {
    rawBody = text;
  }

  const allowed = recording.allowStatus ?? [200];
  if (!allowed.includes(response.status)) {
    console.error(
      `${recording.name}: Rainforest API answered ${response.status} (expected ${allowed.join("/")}); nothing was written.`,
    );
    process.exit(1);
  }

  const fixedSuffix =
    recording.fixed === undefined
      ? ""
      : `?${new URLSearchParams(recording.fixed)}`;
  const fileName =
    recording.name === "categories" && response.status === 402
      ? "categories-payment-required"
      : recording.name;

  const content = `${JSON.stringify(
    {
      operation: `GET api.rainforestapi.com${recording.path}${fixedSuffix}`,
      recorded_at: new Date().toISOString(),
      cut_from: lengths(rawBody),
      input: { query: recording.input },
      request: {
        method: "GET",
        url: `${ORIGIN}${recording.path}?${query}`,
      },
      response: {
        status: response.status,
        headers: {
          "content-type": response.headers.get("content-type") ?? "",
        },
        body: sanitizeBody(rawBody),
      },
    },
    null,
    2,
  )}\n`;

  for (const forbidden of [realKey, INVALID_KEY]) {
    if (forbidden !== undefined && content.includes(forbidden)) {
      console.error("A key appears in a response; nothing was written.");
      process.exit(1);
    }
  }
  files.push([fileName, content]);
  console.log(`${fileName}: status ${response.status}`);
}

mkdirSync(directory, { recursive: true });
for (const [name, content] of files) {
  writeFileSync(new URL(`${name}.json`, directory), content);
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
