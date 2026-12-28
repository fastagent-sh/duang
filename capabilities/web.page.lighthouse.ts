import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that runs a Lighthouse audit on a URL has in common: URL and optional device
// flag in, and Performance / Accessibility / Best Practices / SEO scores (0–100) plus Core Web
// Vitals timings out.
export const webPageLighthouse: CapabilityDefinition = {
  name: "web.page.lighthouse",
  meta: {
    title: "Audit a webpage with Lighthouse",
    topics: ["seo", "web"],
    subject: "web",
    summary:
      "Run a live Google Lighthouse audit to get Performance, SEO, Accessibility and Best Practices scores (0–100).",
    description:
      "Asks the providers that serve it, one after another, for a live Lighthouse audit of `url` (desktop by default, or mobile when `mobile: true`). Returns `url`, plus 0–100 scores for `performance`, `accessibility`, `best_practices` and `seo`, and Core Web Vitals metrics (`fcp_ms`, `lcp_ms`, `tbt_ms`, `cls`) where available.",
    notes: [
      "Live Lighthouse audits render the target page in a headless browser and typically take 10–20 seconds.",
    ],
  },
  input: {
    type: "object",
    properties: {
      url: { type: "string", format: "uri" },
      mobile: { type: "boolean" },
    },
    required: ["url"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      url: { type: "string" },
      performance: { type: "integer" },
      accessibility: { type: "integer" },
      best_practices: { type: "integer" },
      seo: { type: "integer" },
      fcp_ms: { type: "number" },
      lcp_ms: { type: "number" },
      tbt_ms: { type: "number" },
      cls: { type: "number" },
    },
    required: ["url"],
  },
  examples: [
    { input: { url: "https://example.com" } },
    { input: { url: "https://stripe.com", mobile: true } },
  ],
};
