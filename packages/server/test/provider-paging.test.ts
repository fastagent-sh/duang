import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  capabilityOutputOf,
  operationInputOf,
} from "@duang-ai/engine/capability";
import {
  Declined,
  type InputData,
  type Json,
} from "@duang-ai/engine/definition";
import { validateInput } from "@duang-ai/engine/input";
import { binance } from "@duang-ai/providers/binance";
import { canopyapi } from "@duang-ai/providers/canopyapi";
import { coingecko } from "@duang-ai/providers/coingecko";
import { contextDev } from "@duang-ai/providers/context-dev";
import { dataforseo } from "@duang-ai/providers/dataforseo";
import { fred } from "@duang-ai/providers/fred";
import { fundable } from "@duang-ai/providers/fundable";
import { hackerNews } from "@duang-ai/providers/hacker-news";
import { helius } from "@duang-ai/providers/helius";
import { justoneapi } from "@duang-ai/providers/justoneapi";
import { octen } from "@duang-ai/providers/octen";
import { okx } from "@duang-ai/providers/okx";
import { openalex } from "@duang-ai/providers/openalex";
import { peopleDataLabs } from "@duang-ai/providers/people-data-labs";
import { polymarket } from "@duang-ai/providers/polymarket";
import { rainforestapi } from "@duang-ai/providers/rainforestapi";
import { scrapecreators } from "@duang-ai/providers/scrapecreators";
import { serpapi } from "@duang-ai/providers/serpapi";
import { serper } from "@duang-ai/providers/serper";
import { theCompaniesApi } from "@duang-ai/providers/the-companies-api";
import { tikhub } from "@duang-ai/providers/tikhub";
import { tinyfish } from "@duang-ai/providers/tinyfish";
import { twitterapiIo } from "@duang-ai/providers/twitterapi-io";
import { expect, test } from "vitest";
import { after, catalog, operationOf, shipping } from "./support/provider";

shipping(
  binance,
  canopyapi,
  fred,
  fundable,
  hackerNews,
  octen,
  openalex,
  polymarket,
  serper,
  theCompaniesApi,
  coingecko,
  contextDev,
  dataforseo,
  helius,
  justoneapi,
  okx,
  peopleDataLabs,
  rainforestapi,
  scrapecreators,
  serpapi,
  tikhub,
  tinyfish,
  twitterapiIo,
);

interface Recording {
  readonly operation: string;
  readonly input: InputData;
  readonly response: { readonly status: number; readonly body: Json };
}

/** Each operation of a provider that pages, with its recorded answers. */
function paged(provider: string) {
  const dir = resolve(
    import.meta.dirname,
    `../../../providers/${provider}/fixtures`,
  );
  const recordings = readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map(
      (file) =>
        JSON.parse(readFileSync(resolve(dir, file), "utf8")) as Recording,
    );
  return (
    catalog.providers.find((one) => one.name === provider)?.operations ?? []
  )
    .filter((operation) => operation.pagination !== undefined)
    .map((operation) => ({
      id: `${provider}/${operation.name}`,
      recorded: recordings.filter(
        (one) => one.operation === operation.key && one.response.status === 200,
      ),
    }));
}

/** What a recorded answer is followed by: the next page's input, or null on the last page. */
const nextOf = (
  id: string,
  recorded: Recording,
  body = recorded.response.body,
) => after(id, recorded.input, { status: recorded.response.status, body });

// A recording is the first page, and nearly always a page that is followed by another. The ones
// that were recorded where the provider said there was no more are named here.
const RECORDED_LAST = new Set([
  "scrapecreators/v1-tiktok-shop-product-reviews",
  "context-dev/search-companies",
  "context-dev/search-people",
  "canopyapi/get-amazon-product-offers",
  "dataforseo/keyword-ideas",
  "helius/wallet-balances",
  "justoneapi/tiktok-shop-search-products-v1",
  "rainforestapi/offers",
  "tikhub/twitter-web-fetch-post-comments",
]);

// These have no recording, because none could be made (DataForSEO's recorder needs the supplier's
// own login, CoinGecko's Pro host refuses the team's Demo key, and Rainforest API's `demo` key
// only covers documented example queries). Each pages with the same helper as an operation of its
// provider that is recorded: `byOffset` as the backlinks anchors, `numberedPages` as the markets
// of coins, and `PAGE_PAGINATION` as `rainforestapi/search` and `rainforestapi/bestsellers`.
const SHARES_RECORDED_PAGING = new Set([
  "dataforseo/backlinks-backlinks-live",
  "dataforseo/backlinks-referring-domains-live",
  "coingecko/wallet-token-balances",
  "rainforestapi/category",
  "rainforestapi/deals",
  "rainforestapi/reviews",
  "rainforestapi/seller-products",
  "rainforestapi/seller-feedback",
  "rainforestapi/store",
]);

test.each([
  "binance",
  "canopyapi",
  "coingecko",
  "context-dev",
  "dataforseo",
  "helius",
  "justoneapi",
  "okx",
  "people-data-labs",
  "rainforestapi",
  "scrapecreators",
  "serpapi",
  "tikhub",
  "tinyfish",
  "twitterapi-io",
])(
  "%s: every operation that pages was recorded, and its recorded answer is followed by a page the operation takes",
  (provider) => {
    const operations = paged(provider);
    expect(operations.length).toBeGreaterThan(0);
    for (const { id, recorded } of operations) {
      if (SHARES_RECORDED_PAGING.has(id)) continue;
      expect(recorded.length, `${id} was not recorded`).toBeGreaterThan(0);
      if (RECORDED_LAST.has(id)) continue;
      const first = recorded[0] as Recording;
      const next = nextOf(id, first);
      expect(next, id).not.toBeNull();
      // What it sets goes into the input of the first page, which the operation has to take.
      const merged = Object.fromEntries(
        Object.entries({ ...first.input, ...(next as InputData) }).map(
          ([part, value]) => {
            const was = (first.input as Record<string, Json | undefined>)[part];
            const set = (next as Record<string, Json>)[part];
            return [
              part,
              set !== undefined &&
              typeof set === "object" &&
              !Array.isArray(set) &&
              typeof was === "object" &&
              was !== null &&
              !Array.isArray(was)
                ? { ...was, ...set }
                : value,
            ];
          },
        ),
      ) as InputData;
      const checked = validateInput(operationOf(id), merged);
      expect(checked.kind, `${id} does not take its next page`).toBe("valid");
    }
  },
);

// An answer that holds a token can still say it is the last page: asking for the page after it asks
// for what is not there, and a list that ends is not one that goes on.
test("an answer that says there is no more is the last page, though it holds a token", () => {
  const last = (id: string, edit: (body: Record<string, Json>) => void) => {
    const recorded = paged(id.split("/")[0] as string).find(
      (one) => one.id === id,
    )?.recorded[0];
    if (recorded === undefined) throw new Error(`${id} was not recorded`);
    const body = structuredClone(recorded.response.body) as Record<
      string,
      Json
    >;
    edit(body);
    return nextOf(id, recorded, body);
  };
  const at = (body: Record<string, Json>, ...path: string[]) =>
    path
      .slice(0, -1)
      .reduce((one, key) => one[key] as Record<string, Json>, body);
  expect(
    last("scrapecreators/v1-tiktok-search-users", (body) => {
      body.has_more = 0;
    }),
  ).toBeNull();
  expect(
    last("scrapecreators/v1-linkedin-ads-search", (body) => {
      body.isLastPage = true;
    }),
  ).toBeNull();
  expect(
    last("justoneapi/bilibili-get-video-comment-v2", (body) => {
      at(body, "data", "data", "cursor", "is_end").is_end = true;
    }),
  ).toBeNull();
  expect(
    last("justoneapi/zhihu-search-v1", (body) => {
      at(body, "data", "paging", "is_end").is_end = true;
    }),
  ).toBeNull();
  // A page number goes on only while the answer says there are pages left.
  expect(
    last("justoneapi/taobao-search-item-list-v1", (body) => {
      at(body, "data", "model", "page", "totalPages").totalPages = 1;
    }),
  ).toBeNull();
});

// A search that starts at page 1 without being told so is followed by page 2: asking for page 1
// again would give the same results, and a caller that follows the cursors would never end.
test("the page after a first page that did not name its number is the second", () => {
  const recorded = paged("serpapi").find(
    (one) => one.id === "serpapi/amazon-search",
  )?.recorded[0];
  if (recorded === undefined) throw new Error("amazon-search was not recorded");
  expect(nextOf("serpapi/amazon-search", recorded)).toMatchObject({
    query: { page: 2 },
  });
});

test("a search whose cursor is in the body asks for the next page with it", () => {
  const recorded = paged("context-dev").find(
    (one) => one.id === "context-dev/search-news",
  )?.recorded[0];
  if (recorded === undefined) throw new Error("search-news was not recorded");
  expect(nextOf("context-dev/search-news", recorded)).toMatchObject({
    body: { cursor: expect.any(String) },
  });
});

// TinyFish counts its pages from 0: the page after 0 is 1, and one that named no page is the first.
test("the page after a TinyFish search's page 0 is 1, and after one that named none is 1", () => {
  const recorded = paged("tinyfish").find(
    (one) => one.id === "tinyfish/search-web",
  )?.recorded[0];
  if (recorded === undefined) throw new Error("search-web was not recorded");
  const at0 = {
    ...recorded,
    input: { query: { ...(recorded.input.query as object), page: 0 } },
  } as Recording;
  expect(nextOf("tinyfish/search-web", at0)).toMatchObject({
    query: { page: 1 },
  });
  expect(nextOf("tinyfish/search-web", recorded)).toMatchObject({
    query: { page: 1 },
  });
});

// A search that began with `from` goes on with its token, which PDL does not take with `from`.
test("the page after a People Data Labs search that began with `from` does not keep it", () => {
  const recorded = paged("people-data-labs").find(
    (one) => one.id === "people-data-labs/company-search",
  )?.recorded[0];
  if (recorded === undefined)
    throw new Error("company-search was not recorded");
  const asked = {
    ...recorded,
    input: { query: { ...(recorded.input.query as object), from: 10 } },
  } as Recording;
  const next = nextOf("people-data-labs/company-search", asked) as {
    query: Record<string, Json>;
  } | null;
  expect(next?.query.scroll_token).toEqual(expect.any(String));
  expect(next?.query).not.toHaveProperty("from");
});

// OKX's `after` asks for the candles older than a time and `before` for those newer: a next page
// that kept `before` too would ask for the candles between the two, and go nowhere.
test("the page after OKX candles is the older ones, and does not keep `before`", () => {
  const recorded = paged("okx").find((one) => one.id === "okx/candles")
    ?.recorded[0];
  if (recorded === undefined) throw new Error("candles were not recorded");
  const asked = {
    ...recorded,
    input: {
      query: { ...(recorded.input.query as object), before: "1700000000000" },
    },
  } as Recording;
  const next = nextOf("okx/candles", asked) as {
    query: Record<string, Json>;
  } | null;
  expect(next?.query.after).toMatch(/^[0-9]{10,16}$/);
  expect(next?.query).not.toHaveProperty("before");
});

// Binance returns klines oldest first, and `endTime` is inclusive: stepping backward uses one
// millisecond before the oldest open time so the boundary candle is not repeated, while a request
// with `startTime` walks forward past the newest close time and stops once past `endTime`.
test("Binance klines steps backward by endTime and forward when startTime is set", () => {
  const recorded = paged("binance").find((one) => one.id === "binance/klines")
    ?.recorded[0];
  if (recorded === undefined) throw new Error("klines were not recorded");
  const rows = recorded.response.body as readonly (readonly Json[])[];
  const oldestOpen = rows[0]?.[0] as number;
  const newestClose = rows[rows.length - 1]?.[6] as number;

  const backward = nextOf("binance/klines", recorded) as {
    query: Record<string, Json>;
  } | null;
  expect(backward?.query.endTime).toBe(oldestOpen - 1);
  expect(nextOf("binance/klines", recorded, [])).toBeNull();

  const forward = nextOf("binance/klines", {
    ...recorded,
    input: {
      query: { ...(recorded.input.query as object), startTime: oldestOpen },
    },
  }) as { query: Record<string, Json> } | null;
  expect(forward?.query.startTime).toBe(newestClose + 1);

  expect(
    nextOf("binance/klines", {
      ...recorded,
      input: {
        query: {
          ...(recorded.input.query as object),
          startTime: oldestOpen,
          endTime: newestClose,
        },
      },
    }),
  ).toBeNull();
});

// Scrape Creators gives a TikTok keyword search's cursor as text, though its document types the
// parameter a number: the page after is asked with the text, which the operation has to take.
test("the page after a TikTok keyword search is asked with the cursor as the answer gives it, text", () => {
  const id = "scrapecreators/v1-tiktok-search-keyword";
  const recorded = paged("scrapecreators").find((one) => one.id === id)
    ?.recorded[0];
  if (recorded === undefined) throw new Error(`${id} was not recorded`);
  const body = {
    ...(recorded.response.body as Record<string, Json>),
    cursor: "eyJvZmZzZXQiOjEwfQ",
  };
  const next = nextOf(id, recorded, body) as InputData | null;
  expect(next).toMatchObject({ query: { cursor: "eyJvZmZzZXQiOjEwfQ" } });
  expect(validateInput(operationOf(id), next as InputData).kind).toBe("valid");
});

// A page that the provider gave is whole in the answer, whatever `limit` says. The cursor of an
// operation that pages goes on from the end of the provider's page, so a row cut from it for the
// `limit` is a row that no call reaches, and the caller is not told it is missing.
test.each([
  "binance",
  "canopyapi",
  "dataforseo",
  "fred",
  "hacker-news",
  "justoneapi",
  "openalex",
  "polymarket",
  "scrapecreators",
  "serpapi",
  "serper",
  "the-companies-api",
  "tikhub",
  "tinyfish",
  "twitterapi-io",
])(
  "%s: an answer that pages is given whole, not cut to the limit asked",
  (provider) => {
    let compared = 0;
    for (const { id, recorded } of paged(provider)) {
      const operation = operationOf(id);
      if (operation.capability === undefined) continue;
      for (const one of recorded) {
        const answer = {
          status: one.response.status,
          headers: {},
          body: one.response.body,
        };
        const whole = capabilityOutputOf(operation, { query: "x" }, answer);
        const asked = capabilityOutputOf(
          operation,
          { query: "x", limit: 1 },
          answer,
        );
        expect(asked, id).toEqual(whole);
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThan(0);
  },
);

// What an operation cannot give is not given less: it does not answer the question, and the next
// provider is asked.
test.each([
  ["octen/image-search", 10, 11],
  ["tikhub/post-xiaohongshu-pgy-get-blogger-list", 20, 21],
])(
  "%s gives at most %i rows, and declines to give fewer than were asked",
  (id, most, over) => {
    const operation = operationOf(id);
    expect(
      operationInputOf(operation, { query: "x", limit: most }),
    ).not.toBeInstanceOf(Declined);
    expect(
      operationInputOf(operation, { query: "x", limit: over }),
    ).toBeInstanceOf(Declined);
  },
);
