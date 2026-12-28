// Writes the operations of providers/paypal from the OpenAPI 3.0 specifications that PayPal
// publishes (paypal/paypal-rest-api-specifications), one per product, merged into one catalog.
//
//   bun providers/paypal/generate.ts && bunx biome check --write providers/paypal
//
// Covers Orders v2, Payments v2, Invoicing v2, Transaction & Balance Reporting v1, Disputes v1,
// Subscriptions & Plans v1, Catalog Products v1, and Shipment Tracking v1. Excludes mass payout
// disbursements, payment token vaulting, partner referrals, and webhook admin specs.
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp, mergeSpecs } from "../generate-app";

const BASE =
  "https://raw.githubusercontent.com/paypal/paypal-rest-api-specifications/main/openapi";

const SPECS = [
  "checkout_orders_v2.json",
  "payments_payment_v2.json",
  "invoicing_v2.json",
  "reporting_transactions_v1.json",
  "customer_disputes_v1.json",
  "billing_subscriptions_v1.json",
  "catalogs_products_v1.json",
  "shipping_shipment_tracking_v1.json",
];

const NUMERIC_KEYWORDS = [
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "minItems",
  "maxItems",
] as const;

await generateApp({
  provider: "paypal",
  source: "paypal/paypal-rest-api-specifications",
  document: await mergeSpecs(SPECS.map((file) => `${BASE}/${file}`)),
  ignoreHeaders: ["Authorization", "PayPal-Auth-Assertion"],
  // POST operations that only search/read data without mutating state.
  read: (name) => /search/.test(name),
  refuse: ({ path }) =>
    path === "/v2/checkout/orders/order-update-callback"
      ? "It is a PayPal-to-merchant callback specification, not an outbound PayPal endpoint"
      : undefined,
  // Orders v2 schemas name card-on-file metadata (`stored_credential`) and PayPal billing
  // agreement reference IDs (`token: { id, type: "BILLING_AGREEMENT" }`), neither of which is a
  // secret credential.
  keep: ({ path }) => path.startsWith("/v2/checkout/orders"),
  examples: {
    "orders.create": {
      body: {
        intent: "CAPTURE",
        purchase_units: [{ amount: { currency_code: "USD", value: "49.00" } }],
      },
    },
    "invoices.create": {
      body: { detail: { currency_code: "USD" } },
    },
    "invoices.update": {
      invoice_id: "INV2-Z56S-5LLA-Q52L-CPZ5",
      body: { detail: { currency_code: "USD" } },
    },
  },
  group: ({ path }) => {
    if (path.startsWith("/v2/checkout/orders")) return "Orders";
    if (path.startsWith("/v2/payments")) return "Payments";
    if (path.startsWith("/v2/invoicing")) return "Invoicing";
    if (path.startsWith("/v1/reporting")) return "Reporting";
    if (path.startsWith("/v1/customer/disputes")) return "Disputes";
    if (path.startsWith("/v1/billing")) return "Billing & Subscriptions";
    if (path.startsWith("/v1/catalogs")) return "Catalog Products";
    if (path.startsWith("/v1/shipping")) return "Shipment Tracking";
    return "Other";
  },
  prepareDocument: (document) => {
    document.servers = [{ url: "https://api-m.paypal.com" }];
    // PayPal's OpenAPI JSON contains stringified numeric length bounds (e.g. `minLength: "1"`)
    // and PCRE-style regexes (`(?i)^...`, redundant escapes) that fail ECMAScript `/u` checks.
    const normalize = (node: unknown): void => {
      if (Array.isArray(node)) {
        node.forEach(normalize);
        return;
      }
      if (typeof node !== "object" || node === null) return;
      const record = node as Record<string, unknown>;
      for (const keyword of NUMERIC_KEYWORDS) {
        const value = record[keyword];
        if (typeof value === "string" && /^\d+$/.test(value)) {
          record[keyword] = Number(value);
        }
      }
      if (typeof record.pattern === "string") {
        try {
          new RegExp(record.pattern, "u");
        } catch {
          delete record.pattern;
        }
      }
      Object.values(record).forEach(normalize);
    };
    normalize(document);
  },
});
