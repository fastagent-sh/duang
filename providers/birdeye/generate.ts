// Writes the operations of providers/birdeye from the documentation of Birdeye Data.
//
//   bun providers/birdeye/generate.ts && bunx biome check --write providers/birdeye
//
// Birdeye publishes no OpenAPI document of its own, but the page of each endpoint of its
// documentation (a Mintlify site) carries the document for that endpoint, so `fetchMintlify` reads
// the pages of the Data API, the Perps API and the Blockchain API and puts them together. An
// operation is named by its operation id (`defi-price`) and listed under its tag. The many POSTs
// take a list of addresses or wallets in the body, and only read. Left out, and written in
// generated/skipped.ts: the account's own credit usage.
import { fetchMintlify, generate } from "../generate-openapi";

const document = await fetchMintlify(
  "https://data.birdeye.so/docs/llms.txt",
  /\/docs\/(?:data-api|perps-api|blockchain-api)\//,
);

generate({
  provider: "birdeye",
  source: "the pages of https://data.birdeye.so/docs",
  document,
  read: (name) => name.startsWith("post-"),
  // The title alone (`Price`, `Token - Overview`) says too little to search by, so what the
  // endpoint is for follows it.
  prepare: (operation) => {
    const title = String(operation.summary ?? "");
    const first =
      String(operation.description ?? "").split(/(?<=\.)\s/)[0] ?? "";
    if (title !== "" && first !== "") operation.summary = `${title}: ${first}`;
  },
  place: (found) =>
    found.path === "/utils/v1/credits"
      ? { skip: "It tells the account's own credit usage" }
      : (found.tags[0] ?? "Other"),
  rename: (found) => found.name.replace(/^get-/, ""),
});
