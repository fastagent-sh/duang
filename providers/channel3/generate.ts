// Writes the operations of providers/channel3 from the OpenAPI document that Channel3 publishes
// for its API.
//
//   bun providers/channel3/generate.ts && bunx biome check --write providers/channel3
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. The searches, the lookup, the similar-products and
// image searches only read, though they are POST requests; a conversation turn, a link to
// monetize, tracking a price, a review and the rest that change something are writes.
import { generateApp } from "../generate-app";

const LEFT_OUT = [
  [
    /^\/stripe-projects\//,
    "It is for Stripe Projects, which provisions Channel3 for a developer, not data",
  ],
  [/^\/\.well-known\/|^\/ucp\//, "It is a protocol profile, not data"],
  [/^\/v0\/health$|^\/$/, "It is the service's health check, not data"],
  [
    /^\/v1\/conversations\/client_tokens/,
    "It makes or revokes a client token, which is a credential",
  ],
] as const;

await generateApp({
  provider: "channel3",
  source: "Channel3 OpenAPI Spec",
  url: "https://api.trychannel3.com/openapi.json",
  // FastAPI names an operation after its function, its path and its method
  // (`get_product_detail_v1_products__product_id__get`), which is too long a name and says the
  // path twice: the function's name is kept.
  prepare: (operation, at) => {
    const id = operation.operationId;
    const slug = at.path.replace(/[^a-zA-Z0-9]/g, "_");
    const tail = `${slug}_${at.method.toLowerCase()}`;
    if (typeof id === "string" && id.endsWith(tail))
      operation.operationId = id.slice(0, -tail.length);
  },
  read: [
    "search",
    "browse",
    "image-search",
    "similar",
    "lookup-product",
    "find-products-in-image",
    "get-sticker",
  ],
  // The document's `-public` is how it tells these from its own admin routes.
  rename: (found) =>
    found.name.endsWith("-public") ? found.name.slice(0, -7) : undefined,
  group: (found) => {
    const path = found.path;
    if (/^\/v1\/products\/[^/]+\/reviews/.test(path)) return "Reviews";
    if (/^\/v1\/(categories|brands|websites)/.test(path))
      return /categories/.test(path)
        ? "Categories"
        : /brands/.test(path)
          ? "Brands"
          : "Websites";
    if (path.startsWith("/v1/conversations")) return "Conversations";
    if (path.startsWith("/v1/collections")) return "Collections";
    if (path.startsWith("/v1/price-alerts")) return "Price alerts";
    if (/^\/v0\/price-tracking|^\/v1\/product-subscriptions/.test(path))
      return "Price tracking";
    if (path.startsWith("/v1/reporting")) return "Reporting";
    if (path.startsWith("/experimental")) return "Experimental";
    return "Products";
  },
  refuse: (found) => LEFT_OUT.find(([path]) => path.test(found.path))?.[1],
});
