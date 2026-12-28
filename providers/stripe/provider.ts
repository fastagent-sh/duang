import {
  at,
  type InputSchema,
  type JsonSchema,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Stripe: a team's Stripe account — balance, payouts, customers, products, prices, subscriptions,
// invoices, payment intents, charges, refunds, payment links, checkout sessions, disputes, events
// and webhook endpoint configuration — through Stripe's REST API using a team's own Restricted API Key (`rk_live_...` /
// `rk_test_...`) or secret key. It is the team's own account, so it is served only by the team's
// connection, and is never priced or routed.
//
// All Stripe write endpoints accept `application/x-www-form-urlencoded` bodies (`bodyEncoding:
// "form"`), where nested objects and arrays are serialized with bracket notation (e.g.
// `metadata[order_id]=123`, `items[0][price]=price_1`). Operations that create or expose secret
// credentials, webhook signing secrets, ephemeral keys, or raw card numbers are intentionally
// omitted.
//
// Stripe returns HTTP 401 for an invalid API key (read as `credential_refused` by default) and
// HTTP 403 when a Restricted Key lacks permission for an endpoint (`provider_rejected`).

const ORIGIN = "https://api.stripe.com";

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 429) return "rate_limited";
  return response.status === 403 ? "provider_rejected" : undefined;
};

const LIST_PAGINATION: PaginationDefinition = {
  next: ({ input, response }) => {
    if (at(response.body, "has_more") !== true) return null;
    const data = at(response.body, "data");
    if (!Array.isArray(data) || data.length === 0) return null;
    const reverse = input.query.ending_before !== undefined;
    const cursor = at(reverse ? data[0] : data.at(-1), "id");
    if (typeof cursor !== "string" || cursor.length === 0) return null;
    return {
      query: {
        ...input.query,
        [reverse ? "ending_before" : "starting_after"]: cursor,
      },
    };
  },
};

const SEARCH_PAGINATION: PaginationDefinition = {
  next: ({ input, response }) => {
    if (at(response.body, "has_more") !== true) return null;
    const nextPage = at(response.body, "next_page");
    if (typeof nextPage !== "string" || nextPage.length === 0) return null;
    return { query: { ...input.query, page: nextPage } };
  },
};

const LIST_QUERY_PROPS: Record<string, JsonSchema> = {
  limit: {
    type: "integer",
    minimum: 1,
    maximum: 100,
    description: "Number of objects to return (1–100, default 10).",
  },
  starting_after: {
    type: "string",
    minLength: 1,
    description: "Cursor object ID that defines your place in the list.",
  },
  ending_before: {
    type: "string",
    minLength: 1,
    description: "Cursor object ID for paginating backwards.",
  },
};

const listQuery = (extra: Record<string, JsonSchema> = {}): InputSchema => ({
  type: "object",
  properties: {
    query: {
      type: "object",
      properties: { ...LIST_QUERY_PROPS, ...extra },
      not: { required: ["starting_after", "ending_before"] },
    },
  },
  additionalProperties: false,
});

const byId = (param: string, description: string): InputSchema => ({
  type: "object",
  properties: {
    path: {
      type: "object",
      properties: {
        [param]: { type: "string", minLength: 1, description },
      },
      required: [param],
      additionalProperties: false,
    },
  },
  required: ["path"],
  additionalProperties: false,
});

const METADATA: JsonSchema = {
  type: "object",
  description: "Set of key-value pairs attached to the object.",
  maxProperties: 50,
  propertyNames: { minLength: 1, maxLength: 40, pattern: "^[^\\[\\]]+$" },
  additionalProperties: { type: "string", maxLength: 500 },
};

const CHECKOUT_SESSION = byId("session", "Checkout Session ID (cs_...).");
const CHECKOUT_GROUP = "Checkout & Payment Links";
const PRICE = { type: "string", minLength: 1 } as const;
const QUANTITY = { type: "integer", minimum: 1 } as const;
const REDIRECT = { type: "string", format: "duang-http-url" } as const;
const CHECKOUT_TOGGLE: JsonSchema = {
  type: "object",
  properties: { enabled: { type: "boolean" } },
  required: ["enabled"],
  additionalProperties: false,
};
const CHECKOUT_ITEM: JsonSchema = {
  type: "object",
  properties: {
    price: PRICE,
    price_data: {
      type: "object",
      properties: {
        currency: { type: "string", pattern: "^[a-z]{3}$" },
        unit_amount: { type: "integer", minimum: 0 },
        product_data: {
          type: "object",
          properties: {
            name: { type: "string", minLength: 1 },
            metadata: METADATA,
          },
          required: ["name"],
          additionalProperties: false,
        },
      },
      required: ["currency", "unit_amount", "product_data"],
      additionalProperties: false,
    },
    quantity: QUANTITY,
  },
  oneOf: [{ required: ["price"] }, { required: ["price_data"] }],
  required: ["quantity"],
  additionalProperties: false,
};

const operations: OperationDefinition[] = [
  // Balance & Payouts
  {
    name: "get-balance",
    effect: "read",
    meta: {
      group: "Balance & Payouts",
      summary: "Retrieve the current Stripe account balance.",
      description:
        "Returns available, pending, and connect-reserved balances broken down by currency and payment source type.",
    },
    request: { method: "GET", path: "/v1/balance" },
    examples: [{ input: {} }],
  },
  {
    name: "list-balance-transactions",
    effect: "read",
    meta: {
      group: "Balance & Payouts",
      summary: "List ledger transactions affecting the Stripe balance.",
      description:
        "Lists balance transactions (charges, refunds, payouts, adjustments, fees) in reverse chronological order.",
    },
    input: listQuery({
      currency: {
        type: "string",
        description: "Three-letter ISO currency code (e.g. usd).",
      },
      payout: {
        type: "string",
        description: "Only return transactions paid out in this payout ID.",
      },
      type: {
        type: "string",
        description:
          "Filter by transaction type (e.g. charge, refund, payout, adjustment).",
      },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/balance_transactions" },
    examples: [{ input: { query: { limit: 10 } } }],
  },
  {
    name: "list-payouts",
    effect: "read",
    meta: {
      group: "Balance & Payouts",
      summary: "List bank payouts from the Stripe account.",
      description:
        "Lists payouts sent to connected bank accounts or debit cards, optionally filtered by status.",
    },
    input: listQuery({
      status: {
        type: "string",
        enum: ["pending", "paid", "failed", "canceled"],
        description: "Filter payouts by status.",
      },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/payouts" },
    examples: [{ input: { query: { limit: 10, status: "paid" } } }],
  },

  // Customers
  {
    name: "list-customers",
    effect: "read",
    meta: {
      group: "Customers",
      summary: "List customers, optionally filtered by email.",
      description:
        "Returns customers in reverse chronological order. Pass `email` to match an exact customer email.",
    },
    input: listQuery({
      email: { type: "string", description: "Case-sensitive email filter." },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/customers" },
    examples: [{ input: { query: { limit: 10 } } }],
  },
  {
    name: "search-customers",
    effect: "read",
    meta: {
      group: "Customers",
      summary: "Search customers using Stripe Search Query Language.",
      description:
        "Searches customers by email, name, phone, or metadata using Stripe search syntax such as `email:'alice@acme.example'` or `metadata['plan']:'pro'`.",
    },
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            query: {
              type: "string",
              minLength: 1,
              description: "Stripe search query expression.",
            },
            limit: { type: "integer", minimum: 1, maximum: 100 },
            page: { type: "string" },
          },
          required: ["query"],
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    pagination: SEARCH_PAGINATION,
    request: { method: "GET", path: "/v1/customers/search" },
    examples: [
      {
        input: { query: { query: "email:'billing@acme.example'", limit: 10 } },
      },
    ],
  },
  {
    name: "get-customer",
    effect: "read",
    meta: {
      group: "Customers",
      summary: "Retrieve a customer by ID.",
      description:
        "Fetches a single Stripe Customer object (`cus_...`), including default payment settings and metadata.",
    },
    input: byId("customer", "Stripe customer ID (e.g. cus_123)."),
    request: { method: "GET", path: "/v1/customers/{customer}" },
    examples: [{ input: { path: { customer: "cus_Example123" } } }],
  },
  {
    name: "create-customer",
    effect: "write",
    meta: {
      group: "Customers",
      summary: "Create a new Stripe customer.",
      description:
        "Creates a Customer object with optional name, email, phone, description, and metadata.",
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            name: { type: "string" },
            email: { type: "string" },
            phone: { type: "string" },
            description: { type: "string" },
            metadata: METADATA,
          },
          additionalProperties: false,
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/customers", bodyEncoding: "form" },
    examples: [
      {
        input: {
          body: { name: "Acme Corp", email: "billing@acme.example" },
        },
      },
    ],
  },
  {
    name: "update-customer",
    effect: "write",
    meta: {
      group: "Customers",
      summary: "Update fields on an existing Stripe customer.",
      description:
        "Updates name, email, phone, description, or metadata on an existing customer.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            customer: { type: "string", minLength: 1 },
          },
          required: ["customer"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            name: { type: "string" },
            email: { type: "string" },
            phone: { type: "string" },
            description: { type: "string" },
            metadata: METADATA,
          },
          additionalProperties: false,
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/v1/customers/{customer}",
      bodyEncoding: "form",
    },
    examples: [
      {
        input: {
          path: { customer: "cus_Example123" },
          body: { description: "Enterprise annual account" },
        },
      },
    ],
  },

  // Products & Prices
  {
    name: "list-products",
    effect: "read",
    meta: {
      group: "Products & Prices",
      summary: "List products in the Stripe catalog.",
      description: "Returns products, optionally filtered by `active` status.",
    },
    input: listQuery({
      active: { type: "boolean", description: "Filter by active products." },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/products" },
    examples: [{ input: { query: { active: true, limit: 20 } } }],
  },
  {
    name: "create-product",
    effect: "write",
    meta: {
      group: "Products & Prices",
      summary: "Create a new product in Stripe.",
      description:
        "Creates a Product object with name, description, and metadata.",
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            name: { type: "string", minLength: 1 },
            description: { type: "string" },
            active: { type: "boolean" },
            metadata: METADATA,
          },
          required: ["name"],
          additionalProperties: false,
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/products", bodyEncoding: "form" },
    examples: [{ input: { body: { name: "Pro Plan", active: true } } }],
  },
  {
    name: "list-prices",
    effect: "read",
    meta: {
      group: "Products & Prices",
      summary: "List prices, optionally filtered by product or active status.",
      description:
        "Returns Stripe Price objects with unit amounts, currencies, and recurring billing intervals.",
    },
    input: listQuery({
      active: { type: "boolean" },
      product: { type: "string", description: "Filter by product ID." },
      currency: { type: "string" },
      type: { type: "string", enum: ["one_time", "recurring"] },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/prices" },
    examples: [{ input: { query: { active: true, limit: 20 } } }],
  },
  {
    name: "create-price",
    effect: "write",
    meta: {
      group: "Products & Prices",
      summary: "Create a one-time or recurring price for a product.",
      description:
        "Creates a Stripe Price object in minor currency units (`unit_amount`, e.g. 2900 for $29.00 USD).",
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            product: { type: "string", minLength: 1 },
            currency: { type: "string", minLength: 3, maxLength: 3 },
            unit_amount: { type: "integer", minimum: 0 },
            nickname: { type: "string" },
            recurring: {
              type: "object",
              properties: {
                interval: {
                  type: "string",
                  enum: ["day", "week", "month", "year"],
                },
                interval_count: { type: "integer", minimum: 1 },
              },
              required: ["interval"],
              additionalProperties: false,
            },
            metadata: METADATA,
          },
          required: ["product", "currency", "unit_amount"],
          additionalProperties: false,
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/prices", bodyEncoding: "form" },
    examples: [
      {
        input: {
          body: {
            product: "prod_Example123",
            currency: "usd",
            unit_amount: 2900,
            recurring: { interval: "month" },
          },
        },
      },
    ],
  },

  // Subscriptions
  {
    name: "list-subscriptions",
    effect: "read",
    meta: {
      group: "Subscriptions",
      summary: "List subscriptions filtered by customer, price, or status.",
      description:
        "Lists Stripe subscriptions (`sub_...`). Defaults to active subscriptions unless `status` is set (pass `all` to include canceled).",
    },
    input: listQuery({
      customer: { type: "string" },
      price: { type: "string" },
      status: {
        type: "string",
        enum: [
          "active",
          "past_due",
          "unpaid",
          "canceled",
          "incomplete",
          "incomplete_expired",
          "trialing",
          "paused",
          "all",
        ],
      },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/subscriptions" },
    examples: [{ input: { query: { status: "active", limit: 20 } } }],
  },
  {
    name: "get-subscription",
    effect: "read",
    meta: {
      group: "Subscriptions",
      summary: "Retrieve a subscription by ID.",
      description:
        "Fetches full details of a subscription including items, period boundaries, cancellation state, and latest invoice.",
    },
    input: byId("subscription", "Stripe subscription ID (e.g. sub_123)."),
    request: { method: "GET", path: "/v1/subscriptions/{subscription}" },
    examples: [{ input: { path: { subscription: "sub_Example123" } } }],
  },
  {
    name: "update-subscription",
    effect: "write",
    meta: {
      group: "Subscriptions",
      summary:
        "Update a subscription, including scheduling cancellation at period end.",
      description:
        "Updates subscription settings such as `cancel_at_period_end`, `proration_behavior`, `description`, or `metadata`.",
    },
    input: {
      type: "object",
      properties: {
        path: {
          type: "object",
          properties: {
            subscription: { type: "string", minLength: 1 },
          },
          required: ["subscription"],
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            cancel_at_period_end: { type: "boolean" },
            description: { type: "string" },
            proration_behavior: {
              type: "string",
              enum: ["create_prorations", "none", "always_invoice"],
            },
            metadata: METADATA,
          },
          additionalProperties: false,
        },
      },
      required: ["path", "body"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/v1/subscriptions/{subscription}",
      bodyEncoding: "form",
    },
    examples: [
      {
        input: {
          path: { subscription: "sub_Example123" },
          body: { cancel_at_period_end: true },
        },
      },
    ],
  },
  {
    name: "cancel-subscription",
    effect: "write",
    meta: {
      group: "Subscriptions",
      summary: "Immediately cancel an active subscription.",
      description:
        "Cancels the subscription right away. To cancel at the end of the current billing period instead, use `update-subscription` with `cancel_at_period_end: true`.",
    },
    input: byId("subscription", "Stripe subscription ID (e.g. sub_123)."),
    request: { method: "DELETE", path: "/v1/subscriptions/{subscription}" },
    examples: [{ input: { path: { subscription: "sub_Example123" } } }],
  },

  // Invoices
  {
    name: "list-invoices",
    effect: "read",
    meta: {
      group: "Invoices",
      summary: "List invoices by customer, subscription, or status.",
      description:
        "Returns invoices (`in_...`) with totals, amounts paid/due, hosted invoice URLs, and statuses.",
    },
    input: listQuery({
      customer: { type: "string" },
      subscription: { type: "string" },
      status: {
        type: "string",
        enum: ["draft", "open", "paid", "uncollectible", "void"],
      },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/invoices" },
    examples: [{ input: { query: { status: "open", limit: 20 } } }],
  },
  {
    name: "get-invoice",
    effect: "read",
    meta: {
      group: "Invoices",
      summary: "Retrieve an invoice by ID.",
      description:
        "Fetches full details and line items of a single Stripe Invoice (`in_...`).",
    },
    input: byId("invoice", "Stripe invoice ID (e.g. in_123)."),
    request: { method: "GET", path: "/v1/invoices/{invoice}" },
    examples: [{ input: { path: { invoice: "in_Example123" } } }],
  },
  {
    name: "finalize-invoice",
    effect: "write",
    meta: {
      group: "Invoices",
      summary: "Finalize a draft invoice so it can be paid.",
      description:
        "Transitions a draft invoice to `open` and makes its hosted payment page and PDF available.",
    },
    input: byId("invoice", "Stripe draft invoice ID (e.g. in_123)."),
    request: {
      method: "POST",
      path: "/v1/invoices/{invoice}/finalize",
      bodyEncoding: "form",
    },
    examples: [{ input: { path: { invoice: "in_Example123" } } }],
  },
  {
    name: "void-invoice",
    effect: "write",
    meta: {
      group: "Invoices",
      summary: "Void an open, unpaid invoice.",
      description:
        "Marks a finalized open invoice as void so it can no longer be paid.",
    },
    input: byId("invoice", "Stripe open invoice ID (e.g. in_123)."),
    request: {
      method: "POST",
      path: "/v1/invoices/{invoice}/void",
      bodyEncoding: "form",
    },
    examples: [{ input: { path: { invoice: "in_Example123" } } }],
  },

  // Payments & Refunds
  {
    name: "list-payment-intents",
    effect: "read",
    meta: {
      group: "Payments & Refunds",
      summary: "List payment intents, optionally filtered by customer.",
      description:
        "Lists PaymentIntent objects (`pi_...`) tracking payment lifecycle from creation to capture.",
    },
    input: listQuery({
      customer: { type: "string" },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/payment_intents" },
    examples: [{ input: { query: { limit: 10 } } }],
  },
  {
    name: "get-payment-intent",
    effect: "read",
    meta: {
      group: "Payments & Refunds",
      summary: "Retrieve a payment intent by ID.",
      description:
        "Fetches the status, amount, currency, and error details of a single PaymentIntent (`pi_...`).",
    },
    input: byId("intent", "Stripe payment intent ID (e.g. pi_123)."),
    request: { method: "GET", path: "/v1/payment_intents/{intent}" },
    examples: [{ input: { path: { intent: "pi_Example123" } } }],
  },
  {
    name: "list-charges",
    effect: "read",
    meta: {
      group: "Payments & Refunds",
      summary: "List charges by customer or payment intent.",
      description:
        "Lists Charge objects (`ch_...`) with payment method summary, refund state, and receipt URL.",
    },
    input: listQuery({
      customer: { type: "string" },
      payment_intent: { type: "string" },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/charges" },
    examples: [{ input: { query: { limit: 10 } } }],
  },
  {
    name: "list-refunds",
    effect: "read",
    meta: {
      group: "Payments & Refunds",
      summary: "List refunds, optionally filtered by charge or payment intent.",
      description:
        "Returns Refund objects (`re_...`) in reverse chronological order.",
    },
    input: listQuery({
      charge: { type: "string" },
      payment_intent: { type: "string" },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/refunds" },
    examples: [{ input: { query: { limit: 10 } } }],
  },
  {
    name: "create-refund",
    effect: "write",
    meta: {
      group: "Payments & Refunds",
      summary: "Issue a full or partial refund for a charge or payment intent.",
      description:
        "Refunds a Charge (`ch_...`) or PaymentIntent (`pi_...`). Omit `amount` to refund the full remaining amount; specify `amount` in minor currency units for a partial refund.",
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            payment_intent: { type: "string" },
            charge: { type: "string" },
            amount: { type: "integer", minimum: 1 },
            reason: {
              type: "string",
              enum: ["duplicate", "fraudulent", "requested_by_customer"],
            },
            metadata: METADATA,
          },
          additionalProperties: false,
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/v1/refunds", bodyEncoding: "form" },
    examples: [
      {
        input: {
          body: {
            payment_intent: "pi_Example123",
            reason: "requested_by_customer",
          },
        },
      },
    ],
  },

  // Payment Links & Checkout
  {
    name: "list-payment-links",
    effect: "read",
    meta: {
      group: CHECKOUT_GROUP,
      summary: "List shareable Stripe Payment Links.",
      description:
        "Lists Payment Links (`plink_...`), optionally filtered by `active` status.",
    },
    input: listQuery({ active: { type: "boolean" } }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/payment_links" },
    examples: [{ input: { query: { active: true, limit: 10 } } }],
  },
  {
    name: "create-payment-link",
    effect: "write",
    meta: {
      group: CHECKOUT_GROUP,
      summary: "Create a hosted Stripe Payment Link for one or more prices.",
      description:
        "Generates a shareable checkout URL for the given `line_items` (each with a `price` ID and `quantity`).",
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            line_items: {
              type: "array",
              minItems: 1,
              items: {
                type: "object",
                properties: {
                  price: PRICE,
                  quantity: QUANTITY,
                },
                required: ["price", "quantity"],
                additionalProperties: false,
              },
            },
            metadata: METADATA,
          },
          required: ["line_items"],
          additionalProperties: false,
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/v1/payment_links",
      bodyEncoding: "form",
    },
    examples: [
      {
        input: {
          body: { line_items: [{ price: "price_Example123", quantity: 1 }] },
        },
      },
    ],
  },
  {
    name: "create-checkout-session",
    effect: "write",
    meta: {
      group: CHECKOUT_GROUP,
      summary:
        "Create a Stripe-hosted Checkout Session for a one-time payment.",
      description:
        "Use an existing price or inline price_data in minor currency units per item. The selected account determines test or live mode. Return the hosted URL to the buyer; verify payment_status separately before fulfillment.",
    },
    input: {
      type: "object",
      properties: {
        body: {
          type: "object",
          properties: {
            mode: { type: "string", enum: ["payment"] },
            success_url: {
              ...REDIRECT,
              description:
                "Redirect after checkout. Use {CHECKOUT_SESSION_ID} to include the session ID.",
            },
            cancel_url: REDIRECT,
            line_items: {
              type: "array",
              minItems: 1,
              maxItems: 100,
              items: CHECKOUT_ITEM,
            },
            client_reference_id: { type: "string", maxLength: 200 },
            customer: { type: "string", minLength: 1 },
            customer_creation: {
              type: "string",
              enum: ["always", "if_required"],
              description:
                "Create a customer at checkout. Omit when providing an existing customer.",
            },
            customer_update: {
              type: "object",
              description:
                "Choose whether to save the billing address on an existing customer.",
              properties: {
                address: { type: "string", enum: ["auto", "never"] },
              },
              required: ["address"],
              additionalProperties: false,
            },
            adaptive_pricing: CHECKOUT_TOGGLE,
            automatic_tax: CHECKOUT_TOGGLE,
            billing_address_collection: {
              type: "string",
              enum: ["auto", "required"],
            },
            invoice_creation: CHECKOUT_TOGGLE,
            metadata: METADATA,
            payment_intent_data: {
              type: "object",
              properties: { metadata: METADATA },
              required: ["metadata"],
              additionalProperties: false,
            },
          },
          required: ["mode", "success_url", "line_items"],
          dependentRequired: { customer_update: ["customer"] },
          not: { required: ["customer", "customer_creation"] },
          additionalProperties: false,
        },
      },
      required: ["body"],
      additionalProperties: false,
    },
    request: {
      method: "POST",
      path: "/v1/checkout/sessions",
      bodyEncoding: "form",
    },
    examples: [
      {
        input: {
          body: {
            mode: "payment",
            success_url:
              "https://shop.example.com/complete?session_id={CHECKOUT_SESSION_ID}",
            cancel_url: "https://shop.example.com/cart",
            line_items: [{ price: "price_Example123", quantity: 1 }],
          },
        },
      },
    ],
  },
  {
    name: "get-checkout-session",
    effect: "read",
    meta: {
      group: CHECKOUT_GROUP,
      summary: "Retrieve a Checkout Session and its payment status.",
      description:
        "Inspect livemode, status, payment_status and the associated payment_intent. A complete session does not necessarily mean a paid order.",
    },
    input: {
      ...CHECKOUT_SESSION,
      properties: {
        ...CHECKOUT_SESSION.properties,
        query: {
          type: "object",
          properties: {
            "expand[]": {
              type: "array",
              items: { type: "string", minLength: 1 },
              minItems: 1,
              description:
                "Include related objects, e.g. payment_intent for the latest charge.",
            },
          },
        },
      },
    },
    request: { method: "GET", path: "/v1/checkout/sessions/{session}" },
    examples: [
      {
        input: {
          path: { session: "cs_Example123" },
          query: { "expand[]": ["payment_intent"] },
        },
      },
    ],
  },
  {
    name: "list-checkout-session-line-items",
    effect: "read",
    meta: {
      group: CHECKOUT_GROUP,
      summary: "List prices and quantities in a Checkout Session.",
      description:
        "Page through the items purchased in a specific Checkout Session.",
    },
    input: {
      ...CHECKOUT_SESSION,
      properties: { ...CHECKOUT_SESSION.properties, ...listQuery().properties },
    },
    pagination: LIST_PAGINATION,
    request: {
      method: "GET",
      path: "/v1/checkout/sessions/{session}/line_items",
    },
    examples: [
      { input: { path: { session: "cs_Example123" }, query: { limit: 10 } } },
    ],
  },
  {
    name: "list-checkout-sessions",
    effect: "read",
    meta: {
      group: CHECKOUT_GROUP,
      summary: "List Stripe Checkout sessions.",
      description:
        "Lists Checkout Sessions (`cs_...`), optionally filtered by customer, payment intent, or subscription.",
    },
    input: listQuery({
      customer: { type: "string" },
      payment_intent: { type: "string" },
      subscription: { type: "string" },
      status: { type: "string", enum: ["open", "complete", "expired"] },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/checkout/sessions" },
    examples: [{ input: { query: { limit: 10 } } }],
  },

  // Disputes & Events
  {
    name: "list-disputes",
    effect: "read",
    meta: {
      group: "Disputes & Events",
      summary: "List payment disputes and chargebacks.",
      description:
        "Lists Dispute objects (`dp_...`) so teams can monitor open chargebacks and evidence deadlines.",
    },
    input: listQuery({
      charge: { type: "string" },
      payment_intent: { type: "string" },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/disputes" },
    examples: [{ input: { query: { limit: 10 } } }],
  },
  {
    name: "list-webhook-endpoints",
    effect: "read",
    meta: {
      group: "Webhook Endpoints",
      summary: "List configured Stripe webhook endpoints.",
      description:
        "Check endpoint status, destination, API version and enabled_events without creating endpoints or requesting signing secrets.",
    },
    input: listQuery(),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/webhook_endpoints" },
    examples: [{ input: { query: { limit: 10 } } }],
  },
  {
    name: "get-webhook-endpoint",
    effect: "read",
    meta: {
      group: "Webhook Endpoints",
      summary:
        "Inspect the events subscribed to by one Stripe webhook endpoint.",
      description:
        "Check livemode, status and enabled_events. Endpoint configuration alone does not prove successful delivery.",
    },
    input: byId("endpoint", "Webhook endpoint ID (we_...)."),
    request: { method: "GET", path: "/v1/webhook_endpoints/{endpoint}" },
    examples: [{ input: { path: { endpoint: "we_Example123" } } }],
  },
  {
    name: "get-event",
    effect: "read",
    meta: {
      group: "Disputes & Events",
      summary: "Retrieve one Stripe event by ID.",
      description:
        "Inspect an event's type, livemode and pending_webhooks. Reading an event does not replay it or verify a webhook signature.",
    },
    input: byId("event", "Stripe event ID (evt_...)."),
    request: { method: "GET", path: "/v1/events/{event}" },
    examples: [{ input: { path: { event: "evt_Example123" } } }],
  },
  {
    name: "list-events",
    effect: "read",
    meta: {
      group: "Disputes & Events",
      summary:
        "List recent Stripe account events for audit and reconciliation.",
      description:
        "Returns Stripe Event objects (`evt_...`) from the past 30 days, optionally filtered by `type` (e.g. `invoice.payment_failed`).",
    },
    input: listQuery({
      type: {
        type: "string",
        description:
          "Filter by event type (e.g. invoice.payment_failed, customer.subscription.deleted).",
      },
      delivery_success: {
        type: "boolean",
        description:
          "False includes events pending or undelivered to at least one webhook endpoint. This is not a per-endpoint delivery log.",
      },
    }),
    pagination: LIST_PAGINATION,
    request: { method: "GET", path: "/v1/events" },
    examples: [
      { input: { query: { type: "invoice.payment_failed", limit: 10 } } },
      {
        input: {
          query: {
            type: "checkout.session.completed",
            delivery_success: false,
            limit: 10,
          },
        },
      },
    ],
  },
];

export const stripe: ProviderDefinition = {
  name: "stripe",
  meta: {
    title: "Stripe",
    topics: ["payments"],
    kind: "app",
    logo,
    summary:
      "Stripe balances, customers, subscriptions, invoices, payments, refunds, hosted Checkout, events and webhook endpoints.",
    homepage: "https://stripe.com",
    documentation: "https://docs.stripe.com/api",
    ask: [
      {
        say: "Which webhooks receive checkout.session.completed and charge.failed?",
        operation: "list-webhook-endpoints",
      },
      {
        say: "What is our current available and pending Stripe balance?",
        operation: "get-balance",
      },
      {
        say: "Refund payment intent pi_Example123 as requested by customer.",
        operation: "create-refund",
      },
    ],
    limits: [
      "Select the intended account explicitly and check livemode on the balance before writing. For testing, use a separate test connection and verify livemode is false. A dry run sends nothing to Stripe.",
      "Live Checkout URLs can collect real payments. Refunds, cancellations and invoice actions can move money or notify customers.",
      "Prefer a Stripe Restricted API Key (`rk_live_...`) scoped only to the resources the agent needs (for example, read-only for revenue reconciliation).",
      "Endpoints that create or reveal API keys, webhook signing secrets, ephemeral keys, or raw card numbers are intentionally excluded.",
    ],
    keySource: {
      url: "https://dashboard.stripe.com/apikeys",
      steps: [
        "Open the Stripe Dashboard and go to Developers → API keys.",
        "Create a Restricted key (`rk_live_...` or `rk_test_...`) and grant only the resource permissions the agent needs.",
        "Copy the key and save it in your Duang team vault.",
      ],
    },
  },
  hosts: [ORIGIN],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "key",
        label: "Restricted API key",
        placeholder: "rk_live_... or rk_test_...",
      },
    ],
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations,
};
