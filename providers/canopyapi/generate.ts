// Writes the operations of providers/canopyapi from the OpenAPI 3.1 document Canopy API publishes
// at https://rest.canopyapi.co/api/v1/openapi.json.
//
//   bun providers/canopyapi/generate.ts && bunx biome check --write providers/canopyapi
//
// `API-KEY` (injected by auth) is stripped from operation inputs. The two review endpoints
// (`/api/amazon/product/reviews` and `/api/amazon/product/top-reviews`) are omitted because
// Canopy rejects them with HTTP 400 unless the caller supplies a personal Amazon browser session
// cookie in `AMAZON_COOKIE`, which must not be stored in call inputs.
import { generateApp } from "../generate-app";

const COOKIE_ONLY = /^\/api\/amazon\/product\/(?:top-)?reviews$/;
const STRIPPED_HEADERS = new Set(["api-key", "amazon_cookie"]);

await generateApp({
  provider: "canopyapi",
  source: "Canopy API OpenAPI 3.1 Spec",
  url: "https://rest.canopyapi.co/api/v1/openapi.json",
  refuse: (found) =>
    COOKIE_ONLY.test(found.path)
      ? "Requires personal Amazon session cookie (AMAZON_COOKIE)"
      : undefined,
  prepare: (operation) => {
    if (Array.isArray(operation.parameters)) {
      operation.parameters = operation.parameters.filter((param) => {
        if (typeof param !== "object" || param === null) return true;
        const p = param as { in?: unknown; name?: unknown };
        return !(
          p.in === "header" &&
          typeof p.name === "string" &&
          STRIPPED_HEADERS.has(p.name.toLowerCase())
        );
      });
    }
  },
  examples: {
    "get-amazon-product": { asin: "B073JYC4XM", domain: "US" },
    "get-amazon-gtin-from-asin": { asin: "B073JYC4XM", domain: "US" },
    "get-amazon-asin-from-gtin": { gtin: "619659160395", domain: "US" },
    "get-amazon-product-variants": { asin: "B073JYC4XM", domain: "US" },
    "get-amazon-stock-estimates": { asin: "B073JYC4XM", domain: "US" },
    "get-amazon-sales-estimates": { asin: "B073JYC4XM", domain: "US" },
    "get-amazon-product-offers": { asin: "B073JYC4XM", domain: "US" },
    "get-amazon-a-plus-content": { asin: "B073JYC4XM", domain: "US" },
    "get-amazon-product-html": { asin: "B073JYC4XM", domain: "US" },
    "get-amazon-product-markdown": { asin: "B073JYC4XM", domain: "US" },
    "get-amazon-product-search-results": {
      searchTerm: "wireless earbuds",
      domain: "US",
    },
    "get-amazon-search-autocomplete-results": {
      searchTerm: "wireless",
      domain: "US",
    },
    "get-amazon-deals": { domain: "US" },
    "get-amazon-best-sellers": { categoryId: "electronics", domain: "US" },
    "get-amazon-product-category-taxonomy": { domain: "US" },
    "get-amazon-product-category": { categoryId: "172282", domain: "US" },
    "get-amazon-best-seller-categories": { domain: "US" },
    "get-amazon-seller": { sellerId: "A2L77EE7U53NWQ", domain: "US" },
    "get-amazon-author": { asin: "B017M7UJX6", domain: "US" },
  },
  group: (found) => {
    if (found.path.startsWith("/api/amazon/product")) return "Products";
    if (
      found.path === "/api/amazon/search" ||
      found.path === "/api/amazon/autocomplete"
    ) {
      return "Search";
    }
    if (
      found.path.startsWith("/api/amazon/categor") ||
      found.path.startsWith("/api/amazon/bestseller") ||
      found.path === "/api/amazon/deals"
    ) {
      return "Catalog & Deals";
    }
    return "Sellers & Authors";
  },
});
