// Writes the operations of providers/coingecko from the OpenAPI document that CoinGecko publishes
// for its Pro API.
//
//   bun providers/coingecko/generate.ts && bunx biome check --write providers/coingecko
//
// The document is `coingecko/coingecko-api-oas` (pro-api.json): the same reading of it as a team's
// own import, so what is written, in generated/, is each operation as data, which `provider.ts`
// turns into operations. Left out, and written in generated/skipped.ts, is `/key`, which says what
// the account has used and has left, and so is the account's own and not data.
import { fetchJson, generate } from "../generate-openapi";

const SOURCE = "coingecko/coingecko-api-oas pro-api.json";
const URL =
  "https://raw.githubusercontent.com/coingecko/coingecko-api-oas/refs/heads/main/pro-api.json";

const CHARTS =
  /\/(market_chart|ohlc|circulating_supply_chart|total_supply_chart)(\/range)?$/;

function group(path: string): string | { skip: string } {
  if (path === "/key") return { skip: "It tells the account's own usage" };
  if (path.startsWith("/onchain/")) {
    if (/\/wallets\//.test(path)) return "Onchain wallets";
    if (/\/(ohlcv|trades|liquidity_events|holders_chart)/.test(path))
      return "Onchain trades and charts";
    if (/\/simple\//.test(path)) return "Onchain prices";
    if (/\/(tokens|top_traders|top_holders)/.test(path))
      return "Onchain tokens";
    if (/^\/onchain\/networks(\/\{network\}\/dexes)?$/.test(path))
      return "Onchain networks";
    return "Onchain pools";
  }
  if (path.startsWith("/simple/")) return "Simple price";
  if (path.startsWith("/search")) return "Search";
  if (path.startsWith("/coins/categories")) return "Categories";
  if (path.startsWith("/coins/list")) return "Coin lists";
  if (path.startsWith("/coins/"))
    return CHARTS.test(path) ? "Coin charts" : "Coins";
  if (path === "/asset_platforms" || path.startsWith("/token_lists"))
    return "Asset platforms";
  if (path.startsWith("/rwas")) return "Real-world assets";
  if (path.startsWith("/exchanges")) return "Exchanges";
  if (path.startsWith("/derivatives")) return "Derivatives";
  if (path.startsWith("/entities") || /public_treasury/.test(path))
    return "Public treasuries";
  if (path.startsWith("/nfts")) return "NFTs";
  return "Market overview";
}

generate({
  provider: "coingecko",
  source: SOURCE,
  document: await fetchJson(URL),
  prefix: "/api/v3",
  place: (found) => group(found.path.replace(/^\/api\/v3/, "")),
});
