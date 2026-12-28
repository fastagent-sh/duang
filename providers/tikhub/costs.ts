// Writes costs.json: what TikHub charges for each endpoint, in millionths of a dollar. TikHub says it
// itself, at the price of a call of its own (a tenth of a cent), in the list of every endpoint with
// its cost:
//
//   TIKHUB_API_KEY=... bun providers/tikhub/costs.ts
//
// The cost is the endpoint's own, before the discount that a tier of daily requests gives an account,
// so it is the most any account pays; the discount is not applied here.
const key = process.env.TIKHUB_API_KEY;
if (key === undefined || key === "")
  throw new Error("TIKHUB_API_KEY is not set");

const response = await fetch(
  "https://api.tikhub.io/api/v1/tikhub/user/get_all_endpoints_info",
  { headers: { Authorization: `Bearer ${key}` } },
);
if (!response.ok) throw new Error(`TikHub answered ${response.status}`);
const answer = (await response.json()) as {
  readonly data: readonly {
    readonly endpoint_uri: string;
    readonly endpoint_cost: number;
  }[];
};

const costs: Record<string, number> = {};
for (const { endpoint_uri, endpoint_cost } of answer.data)
  costs[endpoint_uri] = Math.round(endpoint_cost * 1_000_000);

const sorted = Object.fromEntries(
  Object.entries(costs).sort(([a], [b]) => a.localeCompare(b)),
);
await Bun.write(
  new URL("./costs.json", import.meta.url),
  `${JSON.stringify(sorted, null, 2)}\n`,
);
console.log(`${Object.keys(sorted).length} endpoints`);
