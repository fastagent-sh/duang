// Writes the operations of providers/helius that are not JSON-RPC methods, from the pages of
// Helius's documentation.
//
//   bun providers/helius/generate.ts && bunx biome check --write providers/helius
//
// Helius publishes no OpenAPI document of its own, but the page of each endpoint of its
// documentation (a Mintlify site) carries the document for that endpoint, so `fetchMintlify` reads
// them from the sitemap (the English pages, which are the ones without a language in the address)
// and puts them together. What is read is the Wallet API (a wallet's balances, its history, its
// transfers, who it is and who funded it) and Parsed Events (transactions decoded by the programs'
// own IDLs). They are REST requests, with the key in the query. The Solana and DAS methods are
// JSON-RPC and are written by hand in rpc.ts. Left out: the webhooks and the project's usage, which
// are the account's own, and everything that sends a transaction. The Parsed Events requests that
// POST a list of signatures or a filter only read.
import { fetchMintlify, generate } from "../generate-openapi";

const document = await fetchMintlify(
  "https://www.helius.dev/docs/sitemap.xml",
  /^https:\/\/www\.helius\.dev\/docs\/api-reference\/(?:wallet-api|parsed-events)\//,
);

generate({
  provider: "helius",
  source: "the pages of https://www.helius.dev/docs/api-reference",
  document,
  read: (name) => name.startsWith("post-"),
  // The key is a parameter of some pages' requests, and is the connection's here.
  prepare: (operation) => {
    if (Array.isArray(operation.parameters))
      operation.parameters = (
        operation.parameters as Record<string, unknown>[]
      ).filter(
        (parameter) =>
          !["api-key", "x-api-key"].includes(
            String(parameter.name).toLowerCase(),
          ),
      );
  },
  place: (found) =>
    found.path.startsWith("/v1/parsed-events") ? "Parsed events" : "Wallets",
  rename: (found) =>
    found.path === "/v1/parsed-events/idl/{programId}"
      ? "parsed-events-idl-versions"
      : found.path
          .replace(/^\/v1\//, "")
          .replace(/\/\{[^}]*\}/g, "")
          .replace(/[^a-z0-9]+/gi, "-")
          .toLowerCase(),
});
