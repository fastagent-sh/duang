// Writes the operations of providers/theirstack from the OpenAPI document that TheirStack publishes
// at https://api.theirstack.com/openapi.json.
//
//   bun providers/theirstack/generate.ts && bunx biome check --write providers/theirstack
//
// Account administration, email preference/unsubscribe links, API key listing, billing, webhooks,
// usage analytics, and dataset credentials are omitted so the catalog focuses on job postings,
// company search, technographics, buying intents, and public reference catalogs. The four POST
// search/lookup endpoints only read and are marked read-only.
import { generateApp } from "../generate-app";

const EXCLUDED =
  /^\/v\d+\/(?:email-preferences|requests|teams|app-urls|api-keys|billing|webhooks|datasets|saved_searches\/alerts\/unsubscribe)/;

await generateApp({
  provider: "theirstack",
  source: "TheirStack OpenAPI 3.1 Spec",
  url: "https://api.theirstack.com/openapi.json",
  refuse: (found) =>
    EXCLUDED.test(found.path)
      ? "Account administration, billing, webhooks, or internal analytics"
      : undefined,
  read: [
    "search-jobs-v1",
    "search-companies-v1",
    "technographics-v1",
    "buying-intents-v1",
  ],
  group: (found) => {
    if (found.path.startsWith("/v1/jobs")) return "Jobs";
    if (found.path.startsWith("/v1/companies")) return "Companies";
    if (found.path.includes("/catalog/")) return "Catalog";
    if (found.path.includes("/company_lists")) return "Company Lists";
    if (found.path.includes("/saved_searches")) return "Saved Searches";
    return "Other";
  },
});
