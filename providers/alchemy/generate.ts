// Writes the operations of providers/alchemy that are REST requests of its multichain Data APIs,
// from the pages of its documentation.
//
//   bun providers/alchemy/generate.ts && bunx biome check --write providers/alchemy
//
// Alchemy publishes no OpenAPI document, but the page of each request of its Data APIs (Portfolio,
// Prices and Transfers, all served from `api.alchemy.com`) says the request in an "Operation
// Specification": the path (after the address of its API), the method and an OpenAPI operation.
// This reads the pages that the Data section of `llms.txt` lists and puts the operations together.
// The pages put the API key in the path (`/data/v1/{apiKey}/assets/...`); here it is sent in the
// `Authorization` header, which Alchemy accepts for every API, so the path has no key and the
// `apiKey` parameter is taken out. The JSON-RPC methods of each chain are written by hand in
// rpc.ts. The Portfolio and Prices requests that POST a list only read.
import { parse } from "yaml";
import { generate } from "../generate-openapi";

const INDEX = "https://www.alchemy.com/docs/data/llms.txt";
const PAGES =
  /^https:\/\/www\.alchemy\.com\/docs\/data\/(?:portfolio-apis|prices-api|transfers-api)\/.+\/(?!.*overview)[a-z0-9-]+\.md$/;

const index = await (await fetch(INDEX)).text();
const links = [
  ...new Set(
    [...index.matchAll(/\((https:\/\/[^)\s]+\.md)\)/g)]
      .map((one) => one[1] as string)
      .filter((link) => PAGES.test(link)),
  ),
];

const paths: Record<string, Record<string, unknown>> = {};
await Promise.all(
  links.map(async (link) => {
    const page = await (await fetch(link)).text();
    const address = /^(?:GET|POST|PUT|DELETE|PATCH) (https:\/\/\S+)$/m.exec(
      page,
    );
    const block = /## Operation Specification\s+```yaml\n([\s\S]*?)\n```/.exec(
      page,
    );
    if (address === null || block === null) return;
    const spec = parse(block[1] as string) as {
      path: string;
      method: string;
      operation: Record<string, unknown>;
    };
    // The address of the page ends with the path of the operation, which starts with the key.
    const url = new URL((address[1] as string).replace(/\{apiKey\}\/?/, ""));
    const operation = structuredClone(spec.operation);
    if (Array.isArray(operation.parameters))
      operation.parameters = (
        operation.parameters as Record<string, unknown>[]
      ).filter((parameter) => parameter.name !== "apiKey");
    paths[url.pathname] = {
      ...paths[url.pathname],
      [spec.method.toLowerCase()]: operation,
    };
  }),
);

generate({
  provider: "alchemy",
  source: "the pages of https://www.alchemy.com/docs/data",
  document: {
    openapi: "3.1.0",
    info: { title: "Alchemy", version: "1" },
    paths,
  },
  read: (name) => name.startsWith("post-"),
  place: (found) =>
    found.path.startsWith("/prices/")
      ? "Prices"
      : found.path.includes("transfers")
        ? "Transfers"
        : "Portfolio",
  // Named for what the page calls it: `Tokens By Wallet` is `tokens-by-wallet`.
  rename: (found) =>
    found.summary
      .replace(/\(.*?\)/g, "")
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase(),
});
