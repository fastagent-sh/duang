// Writes the operations of providers/ahrefs from the OpenAPI document that Ahrefs publishes for
// its API (version 3).
//
//   bun providers/ahrefs/generate.ts && bunx biome check --write providers/ahrefs
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. Ahrefs files each operation under the tool it belongs
// to (Site Explorer, Keywords Explorer, Brand Radar and so on), which is the group here. Its
// reports are read with GET, or with POST where the filter is too long for a query: the POST
// requests of every tool but `management` and `social-media` only read. Everything under
// `management` and `social-media` that is not a GET changes the account's projects, keyword
// lists, Brand Radar prompts and reports, or a scheduled post.
import { generateApp } from "../generate-app";

const TOOLS: Readonly<Record<string, string>> = {
  "site-explorer": "Site Explorer",
  "competitive-analysis": "Competitive Analysis",
  "keywords-explorer": "Keywords Explorer",
  "serp-overview": "SERP Overview",
  "batch-analysis": "Batch Analysis",
  "brand-radar": "Brand Radar",
  "site-audit": "Site Audit",
  "rank-tracker": "Rank Tracker",
  "web-analytics": "Web Analytics",
  gsc: "Google Search Console",
  "social-media": "Social Media",
  "content-helper": "Content Helper",
  management: "Management",
  "subscription-info": "Subscription",
  public: "Free public reports",
};

await generateApp({
  provider: "ahrefs",
  source: "Ahrefs API v3 OpenAPI",
  url: "https://docs.ahrefs.com/openapi.json",
  shareDefs: true,
  // The document is 3.2.0, which the importer does not accept by number. 3.2 adds to 3.1 (a
  // `query` method, streamed media types, a tag's parent) and what this document uses of it is
  // nothing the importer reads, so it is read as 3.1.
  //
  // Ahrefs' `format: "url"` is on a `target` that is "a domain or a URL", and the engine reads that
  // format as an address with its scheme, so a bare domain would be refused. It is taken off.
  prepareDocument: (document) => {
    if (document.openapi === "3.2.0") document.openapi = "3.1.0";
    const open = (node: unknown): void => {
      if (Array.isArray(node)) node.forEach(open);
      else if (typeof node === "object" && node !== null) {
        const record = node as Record<string, unknown>;
        if (record.format === "url") delete record.format;
        Object.values(record).forEach(open);
      }
    };
    open(document);
  },
  read: (name) => !/^(management|social-media)\./.test(name),
  group: (found) => TOOLS[found.path.split("/")[1] ?? ""] ?? "Other",
});
