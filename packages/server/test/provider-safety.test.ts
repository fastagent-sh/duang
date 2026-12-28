import type { Input, Json } from "@duang-ai/engine/definition";
import { nextPage, nextRequest } from "@duang-ai/engine/paging";
import { classify, outputProblems } from "@duang-ai/engine/response";
import { alchemy } from "@duang-ai/providers/alchemy";
import { cloudflare } from "@duang-ai/providers/cloudflare";
import { fly } from "@duang-ai/providers/fly";
import { github } from "@duang-ai/providers/github";
import { googleAnalytics } from "@duang-ai/providers/google-analytics";
import { googleSearchConsole } from "@duang-ai/providers/google-search-console";
import { googleSheets } from "@duang-ai/providers/google-sheets";
import { helius } from "@duang-ai/providers/helius";
import { railway } from "@duang-ai/providers/railway";
import { stripe } from "@duang-ai/providers/stripe";
import { expect, test } from "vitest";
import { redactSecret } from "../src/credentials/inject";
import { safeResponse } from "../src/credentials/response";
import {
  built,
  catalog,
  matched,
  namedOperation,
  operationOf,
  problemsOf,
  shipping,
} from "./support/provider";

shipping(
  alchemy,
  cloudflare,
  fly,
  github,
  googleAnalytics,
  googleSearchConsole,
  googleSheets,
  helius,
  railway,
  stripe,
);

// What the operations of a provider are not allowed to be, and what the provider says an operation
// does (its effect). What a provider answers is tested from recorded answers
// (provider-fixtures.test.ts); an answer written from a document is not a test input.

test("Stripe exposes read-only webhook diagnostics and requires a write for hosted Checkout", () => {
  const base = "https://api.stripe.com/v1";
  expect(matched("POST", `${base}/webhook_endpoints`)).toBeUndefined();
  expect(operationOf("stripe/create-checkout-session").effect).toBe("write");
  for (const path of [
    "webhook_endpoints",
    "webhook_endpoints/we_Example",
    "events/evt_Example",
    "checkout/sessions/cs_Example",
    "checkout/sessions/cs_Example/line_items",
  ]) {
    const name = matched("GET", `${base}/${path}`);
    expect(operationOf(name ?? "").effect).toBe("read");
  }
  expect(
    built("stripe/list-events", {
      query: { type: "charge.failed", delivery_success: false },
    }).query,
  ).toEqual({ type: "charge.failed", delivery_success: "false" });
});

test("hosted Checkout preserves tax, invoice, pricing and customer choices on the wire", () => {
  const id = "stripe/create-checkout-session";
  const metadata = { order: "example" };
  const body = {
    mode: "payment",
    success_url: "https://shop.example.test/done",
    adaptive_pricing: { enabled: false },
    automatic_tax: { enabled: true },
    billing_address_collection: "required",
    invoice_creation: { enabled: true },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: 1000,
          product_data: { name: "Example", metadata },
        },
      },
    ],
    metadata,
    payment_intent_data: { metadata },
  };
  expect(
    built(id, { body: { ...body, customer_creation: "always" } }).request.body,
  ).toMatchObject({
    kind: "form",
    fields: {
      customer_creation: "always",
      "adaptive_pricing[enabled]": "false",
      "automatic_tax[enabled]": "true",
      billing_address_collection: "required",
      "invoice_creation[enabled]": "true",
      "line_items[0][price_data][product_data][metadata][order]": "example",
      "metadata[order]": "example",
      "payment_intent_data[metadata][order]": "example",
    },
  });
  const existing = {
    customer: "cus_Example",
    customer_update: { address: "auto" },
  };
  expect(
    built(id, { body: { ...body, ...existing } }).request.body,
  ).toMatchObject({
    kind: "form",
    fields: { customer: existing.customer, "customer_update[address]": "auto" },
  });
  expect(
    problemsOf(id, {
      body: { ...body, customer_update: existing.customer_update },
    }),
  ).toEqual([expect.stringContaining("/body/customer ")]);
  expect(
    problemsOf(id, {
      body: {
        ...body,
        customer: existing.customer,
        customer_creation: "always",
      },
    }),
  ).toEqual([expect.stringContaining("/body ")]);
});

test("Checkout retrieves an expanded PaymentIntent with Stripe's bracketed query", () => {
  const id = "stripe/get-checkout-session";
  const path = { session: "cs_Example" };
  expect(
    built(id, { path, query: { "expand[]": ["payment_intent"] } }).pairs,
  ).toEqual([["expand[]", "payment_intent"]]);
  expect(problemsOf(id, { path, query: { "expand[]": [""] } })).toEqual([
    expect.stringContaining("/query/expand%5B%5D/0 "),
  ]);
});

test("Stripe lists reject mutually exclusive cursors", () => {
  expect(
    problemsOf("stripe/list-checkout-session-line-items", {
      path: { session: "cs_Example" },
      query: { starting_after: "next", ending_before: "previous" },
    }),
  ).toEqual([expect.stringContaining("/query ")]);
});

test("Checkout validates both redirects and metadata before sending a payment request", () => {
  const id = "stripe/create-checkout-session";
  const body = {
    mode: "payment",
    success_url: "http://localhost:3000/done?session_id={CHECKOUT_SESSION_ID}",
    line_items: [{ price: "price_Example", quantity: 1 }],
  };
  const metadata = Object.fromEntries(
    Array.from({ length: 50 }, (_, i) => [
      String(i).padStart(40, "a"),
      "x".repeat(500),
    ]),
  );
  expect(problemsOf(id, { body: { ...body, metadata } })).toEqual([]);
  for (const invalid of [
    { "order[id]": "x" },
    { ["k".repeat(41)]: "x" },
    { order: "x".repeat(501) },
    { ...metadata, extra: "x" },
  ]) {
    for (const fields of [
      { metadata: invalid },
      { payment_intent_data: { metadata: invalid } },
    ])
      expect(problemsOf(id, { body: { ...body, ...fields } })).not.toEqual([]);
  }
  for (const url of [
    "https://?unexpected",
    "https://invalid host/path",
    "https://example.test:65536",
    "javascript:foo",
    "https://example.test/path with spaces",
  ]) {
    for (const field of ["success_url", "cancel_url"])
      expect(problemsOf(id, { body: { ...body, [field]: url } })).toEqual([
        expect.stringContaining(`/body/${field} `),
      ]);
  }
});

test("Stripe hosted Checkout refuses embedded sessions and ambiguous prices", () => {
  const body = {
    mode: "payment",
    success_url: "https://shop.example.test/done",
    line_items: [{ price: "price_Example", quantity: 1 }],
  };
  const id = "stripe/create-checkout-session";
  const price_data = {
    currency: "usd",
    unit_amount: 100,
    product_data: { name: "Example" },
  };
  expect(
    built(id, { body: { ...body, line_items: [{ price_data, quantity: 1 }] } })
      .request.body,
  ).toMatchObject({
    kind: "form",
    fields: {
      "line_items[0][price_data][unit_amount]": "100",
      "line_items[0][price_data][product_data][name]": "Example",
    },
  });
  expect(
    problemsOf(id, { body: { ...body, ui_mode: "embedded" } }),
  ).not.toEqual([]);
  expect(
    problemsOf(id, {
      body: {
        ...body,
        line_items: [
          {
            price: "price_Example",
            quantity: 1,
            price_data,
          },
        ],
      },
    }),
  ).not.toEqual([]);
});

const cloudflareOperations = () =>
  catalog.providers.find((provider) => provider.name === "cloudflare")
    ?.operations ?? [];

const flyOperations = () =>
  catalog.providers.find((provider) => provider.name === "fly")?.operations ??
  [];

const githubOperations = () =>
  catalog.providers.find((provider) => provider.name === "github")
    ?.operations ?? [];

const railwayOperations = () =>
  catalog.providers.find((provider) => provider.name === "railway")
    ?.operations ?? [];

function operation(id: string) {
  const found = namedOperation(`railway/${id}`);
  if (found === undefined) throw new Error(`No ${id}`);
  return found;
}

/** The document of an operation's example, which is a request of its field. */
const documentOf = (id: string): string => {
  const body = operation(id).examples?.[0]?.input.body as { query: string };
  return body.query;
};

const NODE = "https://mainnet.helius-rpc.com/";

const ANALYTICS = "google-search-console/search-analytics";

const ASKED = {
  path: { siteUrl: "https://www.example.com/" },
  body: {
    startDate: "2026-10-01",
    endDate: "2026-10-28",
    dimensions: ["query"],
    rowLimit: 2,
  },
};

/** The analytics input as a rule reads it, with the page size given. */
const INPUT: Input = {
  path: ASKED.path,
  query: {},
  headers: {},
  body: ASKED.body,
};

test("cloudflare: no operation takes or gives a credential, since a call's request and response are stored", () => {
  const refused =
    /\/(secrets|secrets_store|deploy_hooks)(\/|$)|\/(token|management|temp-access-credentials)$/;
  const credential =
    /secret|password|passphrase|private_key|privatekey|api_key|apikey|access_key|auth_key|credential|bearer|(^|_)token$/i;
  for (const found of cloudflareOperations()) {
    expect(found.request.path, found.id).not.toMatch(refused);
    // A request's body does not carry a secret, a password, a private key or a token.
    const body = found.input.properties.body as
      | { properties?: Record<string, unknown> }
      | undefined;
    for (const name of Object.keys(body?.properties ?? {}))
      expect(name, `${found.id} body`).not.toMatch(credential);
  }
});

test("fly: no operation takes or gives a credential, since a call's request and response are stored", () => {
  const refused =
    /deploy_token|tokens\/(authenticate|authorize|kms|oidc)|secretkeys\/\{secret_name\}\/|credentials|rotate_password|certificates\/custom$/;
  for (const found of flyOperations()) {
    expect(found.request.path, found.id).not.toMatch(refused);
    // A secret's value is neither set nor shown.
    if (found.request.path.includes("/secrets")) {
      const query = found.input.properties.query as
        | { properties: Record<string, unknown> }
        | undefined;
      expect(Object.keys(query?.properties ?? {}), found.id).not.toContain(
        "show_secrets",
      );
      expect(found.request.method === "POST", found.id).toBe(false);
    }
  }
});

test("github: no operation takes or gives a credential, since a call's request and response are stored", () => {
  const refused =
    /\/secrets\/public-key$|\/runners\/(registration-token|remove-token|generate-jitconfig)$|\/access_tokens$/;
  for (const found of githubOperations()) {
    const { method, path } = found.request;
    expect(path, found.id).not.toMatch(refused);
    // A secret's value is neither set nor shown.
    expect(
      method === "PUT" && /\/secrets\/\{secret_name\}$/.test(path),
      found.id,
    ).toBe(false);
    // A webhook is made and changed with its secret in the request.
    expect(
      /^(POST|PATCH)$/.test(method) &&
        /\/hooks(\/\{hook_id\})?(\/config)?$/.test(path),
      found.id,
    ).toBe(false);
    // What secret scanning found is the secret.
    expect(
      method === "GET" &&
        /\/secret-scanning\/alerts(\/\{alert_number\})?$/.test(path),
      found.id,
    ).toBe(false);
  }
});

test("railway: no operation takes or gives a credential, since a call's request and response are stored", () => {
  const forbidden = /token|password|secret|credential|apikey|privatekey/i;
  // A value a caller puts in DNS to prove a domain is theirs, and the progress of rotating a
  // database's password, which says how far it is and holds no password.
  const allowed = new Set([
    "verificationToken",
    "databasePasswordRotationProgress",
  ]);
  const names = (schema: Json, into: string[] = []): string[] => {
    if (Array.isArray(schema)) {
      for (const item of schema) names(item, into);
    } else if (schema !== null && typeof schema === "object") {
      for (const [key, value] of Object.entries(schema)) {
        if (key === "properties" && value !== null && typeof value === "object")
          into.push(...Object.keys(value));
        names(value, into);
      }
    }
    return into;
  };
  for (const found of railwayOperations()) {
    // The arguments of the field, which are the variables, and the types of the schema they use.
    const body = found.input.properties.body as {
      properties: { variables: Json };
    };
    const taken = [
      ...names(body.properties.variables),
      ...names((found.input.$defs ?? {}) as Json),
    ];
    for (const name of taken)
      expect(name, `${found.id} input`).not.toMatch(/^variables$/);
    for (const name of taken)
      expect(forbidden.test(name), `${found.id} input ${name}`).toBe(false);
    // The document names the fields it asks for, and none holds a credential.
    const query = documentOf(found.name);
    const selected = query.slice(query.indexOf("{")).match(/[A-Za-z_]\w*/g);
    for (const word of selected ?? [])
      if (!allowed.has(word))
        expect(forbidden.test(word), `${found.id} selects ${word}`).toBe(false);
  }
  // What would set or show a variable, apply an environment's configuration or make a token.
  for (const id of [
    "variables",
    "variables-for-service-deployment",
    "variable-upsert",
    "variable-collection-upsert",
    "environment-stage-changes",
    "environment-apply-change-set",
    "template-deploy-v2",
    "api-token-create",
    "project-token-create",
    "generate-shell-token",
    "database-password-reset",
    "bucket-s3-credentials",
  ])
    expect(namedOperation(`railway/${id}`), id).toBeUndefined();
  // A service is made without its variables and its registry credentials.
  const { $defs, properties } = operation("service-create").input;
  const { variables } = (properties.body as { properties: { variables: Json } })
    .properties;
  expect(JSON.stringify([variables, $defs])).not.toMatch(
    /registryCredentials|"variables":/,
  );
});

test("alchemy: nothing that sends a transaction is an operation, and a request made by hand to a node is no operation's", () => {
  for (const chain of ["ethereum", "base"])
    expect(
      namedOperation(`alchemy/${chain}-send-raw-transaction`),
    ).toBeUndefined();
  expect(
    matched("POST", "https://eth-mainnet.g.alchemy.com/v2"),
  ).toBeUndefined();
});

test("helius: nothing that sends a transaction or changes the chain is an operation, and a request to the node by hand is no operation's", () => {
  for (const name of ["send-transaction", "request-airdrop"])
    expect(namedOperation(`helius/${name}`), name).toBeUndefined();
  // Every method is the same address, so it is the method that a request is, and a native request
  // to it is not matched with any (it is an unlisted write).
  expect(matched("POST", NODE)).toBeUndefined();
  for (const operation of catalog.providers.find((one) => one.name === "helius")
    ?.operations ?? [])
    if (operation.request.jsonrpc !== undefined)
      expect(operation.effect, operation.id).toBe("read");
});

test("google-search-console: grouped analytics survives credential sanitization with non-shortest double spellings", async () => {
  // Synthetic wire response: do not stringify it before parsing, which hides the rounding case.
  const wire =
    '{"rows":[{"keys":["shoes"],"clicks":75,"impressions":1459,"ctr":0.051405071967100757,"position":11.2}],"responseAggregationType":"byProperty"}';
  const answer = await safeResponse(
    new Response(wire, { headers: { "content-type": "application/json" } }),
    redactSecret({ key: "test-access-token" }),
    [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  );
  expect(answer.kind).toBe("response");
  if (answer.kind !== "response") return;
  const response = {
    ...answer.content.http,
    body: answer.content.data ?? null,
  };
  expect(outputProblems(operationOf(ANALYTICS), response.body)).toEqual([]);
  expect(classify(operationOf(ANALYTICS), INPUT, response)).toMatchObject({
    kind: "succeeded",
  });
  expect(
    nextPage(
      operationOf(ANALYTICS),
      { ...INPUT, body: { ...ASKED.body, rowLimit: 1 } },
      response,
    ),
  ).toEqual({
    kind: "more",
    set: { body: { ...ASKED.body, rowLimit: 1, startRow: 1 } },
  });
});

test("google-analytics: admin operations route to the admin host, and report pagination sends int64 offset as a string", () => {
  expect(built("google-analytics/account-summaries.list", {}).url.href).toBe(
    "https://analyticsadmin.googleapis.com/v1beta/accountSummaries",
  );
  expect(
    built("google-analytics/run-report", {
      path: { propertyId: "123456789" },
      body: { metrics: [{ name: "sessions" }] },
    }).url.href,
  ).toBe(
    "https://analyticsdata.googleapis.com/v1beta/properties/123456789:runReport",
  );

  const runReport = operationOf("google-analytics/run-report");
  const baseInput: Input = {
    path: { propertyId: "123456789" },
    query: {},
    headers: {},
    body: { metrics: [{ name: "sessions" }] },
  };
  const pageResponse = {
    status: 200,
    headers: {},
    body: { rows: [{}, {}], rowCount: 5 },
  };
  const second = nextRequest(catalog, runReport, baseInput, pageResponse);
  expect(second?.body).toEqual({
    metrics: [{ name: "sessions" }],
    offset: "2",
  });
  if (second?.body === undefined) throw new Error("expected second page");
  const third = nextRequest(
    catalog,
    runReport,
    { ...baseInput, body: second.body },
    pageResponse,
  );
  expect(third?.body).toEqual({
    metrics: [{ name: "sessions" }],
    offset: "4",
  });
});

test("google-sheets: developer metadata search is classified as a read", () => {
  expect(
    operationOf("google-sheets/spreadsheets.developer-metadata.search").effect,
  ).toBe("read");
});
