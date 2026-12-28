import {
  at,
  type Json,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
  type TokenExchangeAnswer,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Shopify Admin REST API (2025-01): a team's own Shopify store connected via a Shopify Dev
// Dashboard app's OAuth 2.0 `client_credentials` grant (`POST https://{shop}.myshopify.com/admin/oauth/access_token`)
// and store subdomain (`shop`, the label before `.myshopify.com`). Excludes endpoints that
// mint/reveal storefront or admin tokens, mutate webhook secrets, or permanently delete stores.

function extractShopifyToken(body: Json, status: number): TokenExchangeAnswer {
  if (status === 401 || status === 403) return { kind: "refused" };
  const accessToken = at(body, "access_token");
  const expiresIn = at(body, "expires_in");
  if (typeof accessToken === "string" && accessToken !== "") {
    return {
      kind: "token",
      token: accessToken,
      expiresIn:
        typeof expiresIn === "number" &&
        Number.isFinite(expiresIn) &&
        expiresIn > 0
          ? expiresIn
          : 86_400,
    };
  }
  const error = at(body, "error");
  if (
    status === 400 &&
    (error === "invalid_client" ||
      error === "invalid_request" ||
      error === "unauthorized_client" ||
      error === "access_denied")
  ) {
    return { kind: "refused" };
  }
  return { kind: "unavailable" };
}

const API = "/admin/api/2025-01";

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 402 || response.status === 403)
    return "provider_rejected";
  if (response.status === 429) return "rate_limited";
  return undefined;
};

// Shopify cursor pagination returns `Link: <https://...page_info=TOKEN>; rel="next"`.
const LINK_PAGINATION: PaginationDefinition = {
  next: ({ input, response }) => {
    const link = response.headers.link;
    if (!link) return null;
    const match = /<[^>]*[?&]page_info=([^&>]+)[^>]*>;\s*rel="next"/.exec(link);
    const pageInfo = match?.[1];
    if (!pageInfo) return null;
    const limit =
      typeof input.query.limit === "number" ? input.query.limit : undefined;
    return {
      query: {
        page_info: decodeURIComponent(pageInfo),
        ...(limit === undefined ? {} : { limit }),
      },
    };
  },
};

const operations: readonly OperationDefinition[] = [
  // ── Store ─────────────────────────────────────────────────────────────
  {
    name: "get-shop",
    meta: {
      group: "Store",
      summary: "Get Shopify store profile, currency, timezone, and plan.",
      description:
        "Returns the connected Shopify shop's metadata including name, primary domain, currency, country, timezone, and Shopify plan.",
    },
    effect: "read",
    request: { method: "GET", path: `${API}/shop.json` },
    examples: [{ input: {} }],
  },

  // ── Orders ────────────────────────────────────────────────────────────
  {
    name: "list-orders",
    meta: {
      group: "Orders",
      summary: "List Shopify orders filtered by status, date, or fulfillment.",
      description:
        "Lists orders from the store. Defaults to open orders unless `status: 'any'` is passed. Supports `created_at_min`, `created_at_max`, `financial_status`, `fulfillment_status`, and cursor pagination via `page_info`.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            status: {
              type: "string",
              enum: ["open", "closed", "cancelled", "any"],
            },
            financial_status: {
              type: "string",
              enum: [
                "authorized",
                "pending",
                "paid",
                "partially_paid",
                "refunded",
                "voided",
                "partially_refunded",
                "any",
                "unpaid",
              ],
            },
            fulfillment_status: {
              type: "string",
              enum: ["shipped", "partial", "unshipped", "any", "unfulfilled"],
            },
            created_at_min: { type: "string" },
            created_at_max: { type: "string" },
            updated_at_min: { type: "string" },
            since_id: { type: "string" },
            fields: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 250 },
            page_info: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/orders.json` },
    pagination: LINK_PAGINATION,
    examples: [{ input: { query: { status: "any", limit: 25 } } }],
  },
  {
    name: "get-order",
    meta: {
      group: "Orders",
      summary: "Retrieve a single Shopify order with line items and shipping.",
      description:
        "Returns full details for one order by numeric Shopify order ID, including line items, totals, customer info, discounts, and fulfillment records.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["order_id"],
          properties: { order_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: { fields: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/orders/{order_id}.json` },
    examples: [{ input: { path: { order_id: "5678901234567" } } }],
  },
  {
    name: "count-orders",
    meta: {
      group: "Orders",
      summary: "Count orders matching status and date range filters.",
      description:
        "Returns the integer count of orders matching optional status, financial_status, fulfillment_status, and created_at date bounds.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            status: {
              type: "string",
              enum: ["open", "closed", "cancelled", "any"],
            },
            financial_status: { type: "string" },
            fulfillment_status: { type: "string" },
            created_at_min: { type: "string" },
            created_at_max: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/orders/count.json` },
    examples: [{ input: { query: { status: "any" } } }],
  },
  {
    name: "update-order",
    meta: {
      group: "Orders",
      summary: "Update notes, tags, or contact email on a Shopify order.",
      description:
        "Modifies mutable metadata on an order such as `note`, `tags` (comma-separated string), `email`, or `note_attributes`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: {
          type: "object",
          required: ["order_id"],
          properties: { order_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        body: {
          type: "object",
          required: ["order"],
          properties: {
            order: {
              type: "object",
              properties: {
                note: { type: "string" },
                tags: { type: "string" },
                email: { type: "string" },
                buyer_accepts_marketing: { type: "boolean" },
                note_attributes: { type: "array" },
              },
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "PUT", path: `${API}/orders/{order_id}.json` },
    examples: [
      {
        input: {
          path: { order_id: "5678901234567" },
          body: { order: { tags: "vip, priority-shipping" } },
        },
      },
    ],
  },
  {
    name: "cancel-order",
    meta: {
      group: "Orders",
      summary: "Cancel an unfulfilled Shopify order.",
      description:
        "Cancels an order with a reason (`customer`, `fraud`, `inventory`, `declined`, `other`). Set `email: true` to notify the customer and `restock: true` to return items to inventory.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["order_id"],
          properties: { order_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            reason: {
              type: "string",
              enum: ["customer", "fraud", "inventory", "declined", "other"],
            },
            email: { type: "boolean" },
            restock: { type: "boolean" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: `${API}/orders/{order_id}/cancel.json` },
    examples: [
      {
        input: {
          path: { order_id: "5678901234567" },
          body: { reason: "customer", email: false, restock: true },
        },
      },
    ],
  },

  // ── Products ──────────────────────────────────────────────────────────
  {
    name: "list-products",
    meta: {
      group: "Products",
      summary: "List Shopify products with variants, prices, and status.",
      description:
        "Lists products in the store catalog with optional filters by `status`, `vendor`, `product_type`, `collection_id`, `handle`, or `ids`.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["active", "archived", "draft"] },
            vendor: { type: "string" },
            product_type: { type: "string" },
            collection_id: { type: "string" },
            handle: { type: "string" },
            ids: { type: "string" },
            fields: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 250 },
            page_info: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/products.json` },
    pagination: LINK_PAGINATION,
    examples: [{ input: { query: { status: "active", limit: 25 } } }],
  },
  {
    name: "get-product",
    meta: {
      group: "Products",
      summary: "Get full details and variants for one Shopify product.",
      description:
        "Retrieves a single product by numeric ID including description HTML, tags, images, options, and all SKU variants.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["product_id"],
          properties: { product_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: { fields: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/products/{product_id}.json` },
    examples: [{ input: { path: { product_id: "8901234567890" } } }],
  },
  {
    name: "create-product",
    meta: {
      group: "Products",
      summary: "Create a new product in the Shopify catalog.",
      description:
        "Creates a new product (defaults to `draft` if `status: 'draft'` is specified so merchandisers can review before publishing).",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["product"],
          properties: {
            product: {
              type: "object",
              required: ["title"],
              properties: {
                title: { type: "string", minLength: 1 },
                body_html: { type: "string" },
                vendor: { type: "string" },
                product_type: { type: "string" },
                tags: { type: "string" },
                status: {
                  type: "string",
                  enum: ["active", "archived", "draft"],
                },
                variants: { type: "array" },
              },
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: `${API}/products.json` },
    examples: [
      {
        input: {
          body: {
            product: {
              title: "Merino Travel Hoodie",
              vendor: "Acme Apparel",
              product_type: "Outerwear",
              status: "draft",
            },
          },
        },
      },
    ],
  },
  {
    name: "update-product",
    meta: {
      group: "Products",
      summary: "Update a Shopify product title, description, tags, or status.",
      description:
        "Updates fields on an existing product such as title, HTML description, tags, vendor, or publication status (`active`, `draft`, `archived`).",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: {
          type: "object",
          required: ["product_id"],
          properties: { product_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        body: {
          type: "object",
          required: ["product"],
          properties: {
            product: {
              type: "object",
              properties: {
                title: { type: "string" },
                body_html: { type: "string" },
                vendor: { type: "string" },
                product_type: { type: "string" },
                tags: { type: "string" },
                status: {
                  type: "string",
                  enum: ["active", "archived", "draft"],
                },
              },
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "PUT", path: `${API}/products/{product_id}.json` },
    examples: [
      {
        input: {
          path: { product_id: "8901234567890" },
          body: { product: { tags: "bestseller, fall-2026" } },
        },
      },
    ],
  },
  {
    name: "update-variant",
    meta: {
      group: "Products",
      summary: "Update price, compare-at price, or SKU on a product variant.",
      description:
        "Modifies pricing, SKU, barcode, or inventory policy on an individual Shopify product variant.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: {
          type: "object",
          required: ["variant_id"],
          properties: { variant_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        body: {
          type: "object",
          required: ["variant"],
          properties: {
            variant: {
              type: "object",
              properties: {
                price: { type: "string" },
                compare_at_price: { type: "string" },
                sku: { type: "string" },
                barcode: { type: "string" },
                inventory_policy: {
                  type: "string",
                  enum: ["deny", "continue"],
                },
              },
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "PUT", path: `${API}/variants/{variant_id}.json` },
    examples: [
      {
        input: {
          path: { variant_id: "44123456789012" },
          body: { variant: { price: "79.00", compare_at_price: "95.00" } },
        },
      },
    ],
  },

  // ── Inventory & Locations ─────────────────────────────────────────────
  {
    name: "list-locations",
    meta: {
      group: "Inventory",
      summary: "List fulfillment warehouses and retail store locations.",
      description:
        "Returns all active and inactive Shopify locations with their IDs, addresses, and fulfillment capabilities.",
    },
    effect: "read",
    request: { method: "GET", path: `${API}/locations.json` },
    examples: [{ input: {} }],
  },
  {
    name: "list-inventory-levels",
    meta: {
      group: "Inventory",
      summary: "Query stock levels by inventory item IDs or location IDs.",
      description:
        "Returns available stock quantities across locations. Pass comma-separated `inventory_item_ids` and/or `location_ids`.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            inventory_item_ids: { type: "string" },
            location_ids: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 250 },
            page_info: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/inventory_levels.json` },
    pagination: LINK_PAGINATION,
    examples: [
      { input: { query: { location_ids: "67890123456", limit: 50 } } },
    ],
  },
  {
    name: "set-inventory-level",
    meta: {
      group: "Inventory",
      summary: "Set the available stock count for an item at a location.",
      description:
        "Sets the exact `available` quantity for one `inventory_item_id` at one `location_id`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["location_id", "inventory_item_id", "available"],
          properties: {
            location_id: { type: "integer" },
            inventory_item_id: { type: "integer" },
            available: { type: "integer" },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: `${API}/inventory_levels/set.json` },
    examples: [
      {
        input: {
          body: {
            location_id: 67890123456,
            inventory_item_id: 45123456789012,
            available: 120,
          },
        },
      },
    ],
  },

  // ── Customers ─────────────────────────────────────────────────────────
  {
    name: "list-customers",
    meta: {
      group: "Customers",
      summary: "List Shopify customers with spend and order counts.",
      description:
        "Lists store customer profiles including email, total_spent, orders_count, tags, and default shipping address.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            ids: { type: "string" },
            since_id: { type: "string" },
            created_at_min: { type: "string" },
            updated_at_min: { type: "string" },
            fields: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 250 },
            page_info: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/customers.json` },
    pagination: LINK_PAGINATION,
    examples: [{ input: { query: { limit: 25 } } }],
  },
  {
    name: "search-customers",
    meta: {
      group: "Customers",
      summary: "Search Shopify customers by email, name, tag, or country.",
      description:
        "Searches customers using Shopify query syntax such as `email:ada@example.com`, `tag:vip`, or `country:US`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["query"],
          properties: {
            query: { type: "string", minLength: 1 },
            order: { type: "string" },
            fields: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 250 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/customers/search.json` },
    examples: [{ input: { query: { query: "tag:vip", limit: 20 } } }],
  },
  {
    name: "get-customer",
    meta: {
      group: "Customers",
      summary: "Get a single Shopify customer profile by ID.",
      description:
        "Retrieves one customer profile including addresses, tags, marketing consent, lifetime spend, and last order ID.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["customer_id"],
          properties: { customer_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/customers/{customer_id}.json` },
    examples: [{ input: { path: { customer_id: "7123456789012" } } }],
  },
  {
    name: "update-customer",
    meta: {
      group: "Customers",
      summary: "Update tags, notes, or contact details on a customer.",
      description:
        "Updates mutable fields on a Shopify customer profile such as `tags`, `note`, `first_name`, `last_name`, or `tax_exempt`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: {
          type: "object",
          required: ["customer_id"],
          properties: { customer_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        body: {
          type: "object",
          required: ["customer"],
          properties: {
            customer: {
              type: "object",
              properties: {
                first_name: { type: "string" },
                last_name: { type: "string" },
                note: { type: "string" },
                tags: { type: "string" },
                tax_exempt: { type: "boolean" },
              },
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "PUT", path: `${API}/customers/{customer_id}.json` },
    examples: [
      {
        input: {
          path: { customer_id: "7123456789012" },
          body: { customer: { tags: "vip, wholesale" } },
        },
      },
    ],
  },

  // ── Discounts & Collections ───────────────────────────────────────────
  {
    name: "list-price-rules",
    meta: {
      group: "Discounts",
      summary: "List Shopify discount price rules and eligibility criteria.",
      description:
        "Returns configured price rules including discount value, value_type (`percentage` or `fixed_amount`), usage limits, and active windows.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            limit: { type: "integer", minimum: 1, maximum: 250 },
            page_info: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/price_rules.json` },
    pagination: LINK_PAGINATION,
    examples: [{ input: { query: { limit: 25 } } }],
  },
  {
    name: "list-discount-codes",
    meta: {
      group: "Discounts",
      summary: "List discount codes belonging to a price rule.",
      description:
        "Returns all coupon codes and redemption counts under a specific Shopify `price_rule_id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["price_rule_id"],
          properties: { price_rule_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: `${API}/price_rules/{price_rule_id}/discount_codes.json`,
    },
    examples: [{ input: { path: { price_rule_id: "1345678901234" } } }],
  },
  {
    name: "list-custom-collections",
    meta: {
      group: "Discounts",
      summary: "List manual product collections in the Shopify store.",
      description:
        "Returns custom product collections with titles, handles, sort order, and publication timestamps.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            title: { type: "string" },
            handle: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 250 },
            page_info: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: `${API}/custom_collections.json` },
    pagination: LINK_PAGINATION,
    examples: [{ input: { query: { limit: 25 } } }],
  },

  // ── Fulfillments ──────────────────────────────────────────────────────
  {
    name: "list-order-fulfillments",
    meta: {
      group: "Fulfillments",
      summary: "List shipments and tracking numbers for a Shopify order.",
      description:
        "Returns all fulfillment records on an order including carrier name, tracking numbers, tracking URLs, and shipment status.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["order_id"],
          properties: { order_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: `${API}/orders/{order_id}/fulfillments.json`,
    },
    examples: [{ input: { path: { order_id: "5678901234567" } } }],
  },
  {
    name: "list-fulfillment-orders",
    meta: {
      group: "Fulfillments",
      summary: "List fulfillment orders and assigned locations for an order.",
      description:
        "Returns fulfillment orders showing which warehouse owns each line item, hold status, and supported fulfillment actions.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["order_id"],
          properties: { order_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: `${API}/orders/{order_id}/fulfillment_orders.json`,
    },
    examples: [{ input: { path: { order_id: "5678901234567" } } }],
  },
];

export const shopify: ProviderDefinition = {
  name: "shopify",
  meta: {
    title: "Shopify",
    topics: ["ecommerce"],
    kind: "app",
    logo,
    summary:
      "A team's Shopify store: orders, products, variants, inventory levels, customers, discounts and shipments.",
    homepage: "https://www.shopify.com",
    documentation: "https://shopify.dev/docs/api/admin-rest",
    ask: [
      {
        say: "Show unfulfilled Shopify orders from the past 7 days.",
        operation: "list-orders",
      },
      {
        say: "Check inventory levels for our top products across warehouses.",
        operation: "list-inventory-levels",
      },
      {
        say: "Find VIP Shopify customers and inspect their recent orders.",
        operation: "search-customers",
      },
    ],
    limits: [
      "Enter only the store subdomain label for `shop` (for example `my-brand` for `my-brand.myshopify.com`, without `.myshopify.com` or `https://`).",
      "Grant your Shopify Dev Dashboard app only the Admin API scopes needed (such as `read_orders`, `read_products`, `read_customers`, `read_inventory`).",
      "Cancelling orders, changing prices, or setting inventory updates live storefront state immediately; token-minting and store-deletion endpoints are excluded.",
    ],
    keySource: {
      url: "https://dev.shopify.com/dashboard",
      steps: [
        "Open Shopify Dev Dashboard, create or select your store's app, configure the Admin API scopes needed, and install it on your store.",
        "Copy the app's Client ID and Client Secret from Settings.",
        "Enter your store subdomain (before `.myshopify.com`), Client ID, and Client Secret; Duang exchanges and renews 24-hour Admin API tokens automatically.",
      ],
    },
  },
  hosts: ["https://myshopify.com"],
  auth: {
    fields: [
      { name: "shop", label: "Store subdomain", placeholder: "my-brand" },
      { name: "clientId", secret: false, label: "Client ID" },
      {
        name: "clientSecret",
        secret: true,
        label: "Client Secret",
        placeholder: "shpss_...",
      },
    ],
    tokenExchange: {
      url: "https://myshopify.com/admin/oauth/access_token",
      hostPrefix: "{shop}",
      method: "POST",
      format: "form",
      body: {
        grant_type: "client_credentials",
        client_id: "{clientId}",
        client_secret: "{clientSecret}",
      },
      extract: extractShopifyToken,
    },
    inject: [
      { in: "host", value: "{shop}" },
      {
        in: "header",
        name: "X-Shopify-Access-Token",
        value: "{key}",
      },
    ],
  },
  failure,
  operations,
};
