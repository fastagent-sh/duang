// Writes the operations of providers/scrapecreators from the OpenAPI document that Scrape Creators
// publishes.
//
//   bun providers/scrapecreators/generate.ts && bunx biome check --write providers/scrapecreators
//
// The document is read as a team's own import of one is, and each operation is listed under its
// tag, which is a platform (TikTok, Instagram, YouTube) or a tool. Left out, and written in
// generated/skipped.ts, are the requests about the account itself: its credit balance and what it
// has used. Three requests are POSTs only because their input is long, and read.
import { fetchJson, generate } from "../generate-openapi";

generate({
  provider: "scrapecreators",
  source: "https://docs.scrapecreators.com/openapi.json",
  document: await fetchJson("https://docs.scrapecreators.com/openapi.json"),
  read: [
    "post-v1-facebook-ad-library-search-ads",
    "post-v1-facebook-ad-library-company-ads",
    "post-v1-reddit-post-comments",
  ],
  place: (found) =>
    found.path.startsWith("/v1/account/")
      ? { skip: "It is about the account's own credits and usage" }
      : (found.tags[0] ?? "Other"),
  rename: (found) => found.name.replace(/^get-/, ""),
});
