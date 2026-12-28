import {
  at,
  decline,
  filled,
  type Json,
  type NoResultRule,
} from "@duang-ai/engine/definition";
import {
  entries,
  isoOf,
  listOf,
  num,
  type Serves,
  textOf,
  wholeOf,
} from "../serve";
import { COUNTRY_LOCATIONS } from "./countries";

// What the pages of Google results are to a capability. DataForSEO asks for a place and a language
// of its own accord, so what is asked of it has to say both: a country (or a place's name) and a
// language. A question that does not is not one it can answer. What was found is the `items` of the
// task's first `result`, of which only those of the kind asked for are the capability's: the page
// also has ads, a knowledge panel and the rest, each as an item of its own kind.

const FOUND = (body: Json, type: string): Json[] =>
  listOf(at(body, "tasks", 0, "result", 0, "items")).filter(
    (item) => at(item, "type") === type,
  );

/** A task that completed and found nothing of the kind, or that says no results (40102). */
const none = (type: string): NoResultRule => ({
  when: ({ response }) => {
    if (at(response.body, "tasks", 0, "status_code") === 40102) return true;
    return (
      response.status === 200 &&
      at(response.body, "tasks", 0, "status_code") === 20000 &&
      FOUND(response.body, type).length === 0
    );
  },
});

/** A task that completed with no item, or that says no results (40102). */
const itemless: NoResultRule = {
  when: ({ response }) =>
    at(response.body, "tasks", 0, "status_code") === 40102 ||
    (response.status === 200 &&
      at(response.body, "tasks", 0, "status_code") === 20000 &&
      !filled(at(response.body, "tasks", 0, "result", 0, "items"))),
};

/** The place a question is asked from: a place's name, or the country's code in DataForSEO's table. */
function placeOf(asked: Readonly<Record<string, Json>>) {
  if (typeof asked.location === "string")
    return { location_name: asked.location };
  const code = COUNTRY_LOCATIONS[String(asked.country)];
  return code === undefined ? undefined : { location_code: code };
}

/**
 * What DataForSEO takes for a target: a domain without its scheme and `www.`, or a page's address
 * with its scheme. A site's address with nothing after the host is the domain.
 */
function targetOf(target: string): string {
  const given = /^[a-z][a-z0-9+.-]*:\/\//i.test(target)
    ? target
    : `https://${target}`;
  let url: URL;
  try {
    url = new URL(given);
  } catch {
    return target;
  }
  const bare = url.hostname.replace(/^www\./, "");
  return url.pathname === "/" && url.search === "" && url.hash === ""
    ? bare
    : `${url.protocol}//${url.hostname}${url.pathname}${url.search}`;
}

const unplaced = (asked: Readonly<Record<string, Json>>) =>
  asked.country === undefined
    ? decline("needs a country or a place", "country")
    : decline(`has no ${asked.country}`, "country");

export const SERVES: Record<string, Serves> = {
  "backlinks-summary-live": {
    capability: {
      name: "seo.backlinks.summary",
      input: (asked) => ({
        body: [{ target: targetOf(String(asked.target)) }],
      }),
      output: ({ response }) => ({
        backlinks: wholeOf(
          at(response.body, "tasks", 0, "result", 0, "backlinks"),
        ),
        referring_domains: wholeOf(
          at(response.body, "tasks", 0, "result", 0, "referring_domains"),
        ),
      }),
    },
    // A target with no link is answered with nothing under `result`, or with 40102.
    noResult: {
      when: ({ response }) =>
        at(response.body, "tasks", 0, "status_code") === 40102 ||
        (response.status === 200 &&
          at(response.body, "tasks", 0, "status_code") === 20000 &&
          typeof at(response.body, "tasks", 0, "result", 0, "backlinks") !==
            "number"),
    },
  },
  "backlinks-backlinks-live": {
    capability: {
      name: "seo.backlinks.list",
      input: (asked) => ({
        body: [
          { target: targetOf(String(asked.target)), limit: asked.limit ?? 50 },
        ],
      }),
      output: ({ response }) => ({
        backlinks: listOf(
          at(response.body, "tasks", 0, "result", 0, "items"),
        ).flatMap((one) => {
          const source = textOf(at(one, "url_from"));
          const target = textOf(at(one, "url_to"));
          return source === undefined || target === undefined
            ? []
            : [
                {
                  source_url: source,
                  target_url: target,
                  anchor: textOf(at(one, "anchor")),
                  first_seen: textOf(at(one, "first_seen")),
                  dofollow:
                    typeof at(one, "dofollow") === "boolean"
                      ? at(one, "dofollow")
                      : undefined,
                },
              ];
        }),
      }),
    },
    noResult: itemless,
  },
  "backlinks-referring-domains-live": {
    capability: {
      name: "seo.backlinks.domains",
      input: (asked) => ({
        body: [
          {
            target: targetOf(String(asked.target)),
            order_by: ["backlinks,desc"],
            limit: asked.limit ?? 50,
          },
        ],
      }),
      output: ({ response }) => ({
        domains: listOf(
          at(response.body, "tasks", 0, "result", 0, "items"),
        ).flatMap((one) => {
          const domain = textOf(at(one, "domain"));
          return domain === undefined
            ? []
            : [
                {
                  domain,
                  backlinks: wholeOf(at(one, "backlinks")),
                  first_seen: textOf(at(one, "first_seen")),
                },
              ];
        }),
      }),
    },
    noResult: itemless,
  },
  "serp-google-autocomplete-live-advanced": {
    capability: {
      name: "google.autocomplete.suggest",
      input: (asked) => {
        const place = placeOf(asked);
        if (place === undefined) return unplaced(asked);
        if (asked.language === undefined)
          return decline("needs a language", "language");
        return {
          body: [
            { keyword: asked.query, ...place, language_code: asked.language },
          ],
        };
      },
      output: ({ response }) => ({
        suggestions: listOf(
          at(response.body, "tasks", 0, "result", 0, "items"),
        ).flatMap((item) => {
          const suggestion = textOf(at(item, "suggestion"));
          return suggestion === undefined ? [] : [suggestion];
        }),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "tasks", 0, "status_code") === 40102 ||
        (response.status === 200 &&
          at(response.body, "tasks", 0, "status_code") === 20000 &&
          !filled(at(response.body, "tasks", 0, "result", 0, "items"))),
    },
  },
  "serp-google-organic-live-advanced": {
    capability: {
      name: "google.serp.organic",
      input: (asked) => {
        const place = placeOf(asked);
        if (place === undefined) return unplaced(asked);
        if (asked.language === undefined)
          return decline("needs a language", "language");
        return {
          body: [
            { keyword: asked.query, ...place, language_code: asked.language },
          ],
        };
      },
      output: ({ response }) => ({
        results: FOUND(response.body, "organic").flatMap((item) => {
          const title = textOf(at(item, "title"));
          const link = textOf(at(item, "url"));
          return title === undefined || link === undefined
            ? []
            : [
                {
                  position: wholeOf(at(item, "rank_group")),
                  title,
                  link,
                  snippet: textOf(at(item, "description")),
                },
              ];
        }),
      }),
    },
    noResult: none("organic"),
  },
  "serp-google-maps-live-advanced": {
    capability: {
      name: "google.serp.maps",
      input: (asked) => {
        const place = placeOf(asked);
        if (place === undefined) return unplaced(asked);
        if (asked.language === undefined)
          return decline("needs a language", "language");
        return {
          body: [
            {
              keyword: asked.query,
              ...place,
              language_code: asked.language,
              // `@` and the point, which DataForSEO takes without the sign.
              location_coordinate:
                typeof asked.ll === "string" ? asked.ll.slice(1) : undefined,
            },
          ],
        };
      },
      output: ({ response }) => ({
        places: FOUND(response.body, "maps_search").flatMap((item) => {
          const title = textOf(at(item, "title"));
          return title === undefined
            ? []
            : [
                {
                  position: wholeOf(at(item, "rank_group")),
                  title,
                  address: textOf(at(item, "address")),
                  rating: num(at(item, "rating", "value")),
                },
              ];
        }),
      }),
    },
    noResult: none("maps_search"),
  },
  "dataforseo-labs-google-domain-rank-overview-live": {
    capability: {
      name: "seo.domain.traffic",
      input: (asked) => ({
        body: [
          {
            target: targetOf(String(asked.domain)),
            location_code:
              COUNTRY_LOCATIONS[String(asked.country ?? "US")] ?? 2840,
            language_code:
              typeof asked.language === "string" ? asked.language : "en",
          },
        ],
      }),
      output: ({ input, response }) => {
        const r0 = at(response.body, "tasks", 0, "result", 0);
        const m = at(r0, "items", 0, "metrics");
        const org = at(m, "organic");
        const paid = at(m, "paid");
        const p1 = wholeOf(at(org, "pos_1")) ?? 0;
        const p23 = wholeOf(at(org, "pos_2_3")) ?? 0;
        const p410 = wholeOf(at(org, "pos_4_10")) ?? 0;
        return {
          domain: textOf(at(r0, "target")) ?? targetOf(String(input.domain)),
          organic_traffic: num(at(org, "etv")),
          organic_keywords: wholeOf(at(org, "count")),
          organic_traffic_value_usd: num(
            at(org, "estimated_paid_traffic_cost"),
          ),
          paid_traffic: num(at(paid, "etv")),
          paid_keywords: wholeOf(at(paid, "count")),
          top_1: p1,
          top_3: p1 + p23,
          top_10: p1 + p23 + p410,
        };
      },
    },
    noResult: itemless,
  },
  "dataforseo-labs-google-competitors-domain-live": {
    capability: {
      name: "seo.domain.competitors",
      input: (asked) => ({
        body: [
          {
            target: targetOf(String(asked.domain)),
            location_code:
              COUNTRY_LOCATIONS[String(asked.country ?? "US")] ?? 2840,
            language_code:
              typeof asked.language === "string" ? asked.language : "en",
            limit: typeof asked.limit === "number" ? asked.limit : 10,
            exclude_top_domains:
              typeof asked.exclude_top_domains === "boolean"
                ? asked.exclude_top_domains
                : true,
          },
        ],
      }),
      output: ({ input, response }) => {
        const self = targetOf(String(input.domain)).toLowerCase();
        return {
          competitors: entries(
            at(response.body, "tasks", 0, "result", 0, "items"),
            (item) => {
              const domain = textOf(at(item, "domain"));
              if (domain !== undefined && domain.toLowerCase() === self) {
                return {};
              }
              const org = at(item, "full_domain_metrics", "organic");
              return {
                domain,
                intersections: wholeOf(at(item, "intersections")),
                avg_position: num(at(item, "avg_position")),
                organic_traffic: num(at(org, "etv")),
                organic_keywords: wholeOf(at(org, "count")),
              };
            },
            ["domain"],
          ),
        };
      },
    },
    noResult: itemless,
  },
  "dataforseo-labs-google-ranked-keywords-live": {
    capability: {
      name: "seo.domain.keywords",
      input: (asked) => ({
        body: [
          {
            target: targetOf(String(asked.domain)),
            location_code:
              COUNTRY_LOCATIONS[String(asked.country ?? "US")] ?? 2840,
            language_code:
              typeof asked.language === "string" ? asked.language : "en",
            limit: typeof asked.limit === "number" ? asked.limit : 20,
          },
        ],
      }),
      output: ({ response }) => ({
        keywords: entries(
          at(response.body, "tasks", 0, "result", 0, "items"),
          (item) => {
            const kd = at(item, "keyword_data");
            const ki = at(kd, "keyword_info");
            const serp = at(item, "ranked_serp_element", "serp_item");
            return {
              keyword: textOf(at(kd, "keyword")),
              position: wholeOf(at(serp, "rank_group")),
              search_volume: wholeOf(at(ki, "search_volume")),
              cpc: num(at(ki, "cpc")),
              traffic: num(at(serp, "etv")),
              url: textOf(at(serp, "url")),
            };
          },
          ["keyword"],
        ),
      }),
    },
    noResult: itemless,
  },
  "backlinks-anchors-live": {
    capability: {
      name: "seo.backlinks.anchors",
      input: (asked) => ({
        body: [
          {
            target: targetOf(String(asked.target)),
            limit: typeof asked.limit === "number" ? asked.limit : 20,
          },
        ],
      }),
      output: ({ response }) => ({
        anchors: entries(
          at(response.body, "tasks", 0, "result", 0, "items"),
          (item) => ({
            anchor: textOf(at(item, "anchor")),
            backlinks: wholeOf(at(item, "backlinks")),
            referring_domains: wholeOf(at(item, "referring_domains")),
            rank: wholeOf(at(item, "rank")),
          }),
          ["anchor"],
        ),
      }),
    },
    noResult: itemless,
  },
  "on-page-lighthouse-live-json": {
    capability: {
      name: "web.page.lighthouse",
      input: (asked) => ({
        body: [
          {
            url: asked.url,
            for_mobile: asked.mobile === true,
          },
        ],
      }),
      output: ({ input, response }) => {
        const r0 = at(response.body, "tasks", 0, "result", 0);
        const cats = at(r0, "categories");
        const audits = at(r0, "audits");
        const pct = (v: Json | undefined) => {
          const n = num(v);
          return n === undefined ? undefined : Math.round(n * 100);
        };
        return {
          url:
            textOf(at(r0, "finalDisplayedUrl")) ??
            textOf(at(r0, "requestedUrl")) ??
            String(input.url),
          performance: pct(at(cats, "performance", "score")),
          accessibility: pct(at(cats, "accessibility", "score")),
          best_practices: pct(at(cats, "best-practices", "score")),
          seo: pct(at(cats, "seo", "score")),
          fcp_ms: num(at(audits, "first-contentful-paint", "numericValue")),
          lcp_ms: num(at(audits, "largest-contentful-paint", "numericValue")),
          tbt_ms: num(at(audits, "total-blocking-time", "numericValue")),
          cls: num(at(audits, "cumulative-layout-shift", "numericValue")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "tasks", 0, "status_code") === 40102 ||
        (response.status === 200 &&
          at(response.body, "tasks", 0, "status_code") === 20000 &&
          !filled(at(response.body, "tasks", 0, "result", 0, "categories"))),
    },
  },
  "app-data-apple-app-listings-search-live": {
    capability: {
      name: "apps.ios.search",
      input: (asked) => ({
        body: [
          {
            title: asked.query,
            limit: typeof asked.limit === "number" ? asked.limit : 10,
          },
        ],
      }),
      output: ({ response }) => ({
        apps: entries(
          listOf(at(response.body, "tasks", 0, "result", 0, "items")).flatMap(
            (entry) => {
              const item = at(entry, "item");
              return item !== undefined && item !== null ? [item] : [];
            },
          ),
          (item) => ({
            app_id: textOf(at(item, "app_id")),
            title: textOf(at(item, "title")),
            url: textOf(at(item, "url")),
            developer: textOf(at(item, "developer")),
            rating: num(at(item, "rating", "value")),
            ratings_count: wholeOf(at(item, "rating", "votes_count")),
            description: textOf(at(item, "description"))?.slice(0, 400),
            icon_url: textOf(at(item, "icon")),
          }),
          ["app_id", "title", "url"],
        ),
      }),
    },
    noResult: itemless,
  },
  "app-data-google-app-listings-search-live": {
    capability: {
      name: "apps.android.search",
      input: (asked) => ({
        body: [
          {
            title: asked.query,
            limit: typeof asked.limit === "number" ? asked.limit : 10,
          },
        ],
      }),
      output: ({ response }) => ({
        apps: entries(
          listOf(at(response.body, "tasks", 0, "result", 0, "items")).flatMap(
            (entry) => {
              const item = at(entry, "item");
              return item !== undefined && item !== null ? [item] : [];
            },
          ),
          (item) => ({
            app_id: textOf(at(item, "app_id")),
            title: textOf(at(item, "title")),
            url: textOf(at(item, "url")),
            developer: textOf(at(item, "developer")),
            rating: num(at(item, "rating", "value")),
            ratings_count: wholeOf(at(item, "rating", "votes_count")),
            installs: textOf(at(item, "installs")),
            description: textOf(at(item, "description"))?.slice(0, 400),
            icon_url: textOf(at(item, "icon")),
          }),
          ["app_id", "title", "url"],
        ),
      }),
    },
    noResult: itemless,
  },
  "domain-analytics-technologies-domain-technologies-live": {
    capability: {
      name: "companies.technographics",
      input: (asked) => ({
        body: [{ target: targetOf(String(asked.domain)) }],
      }),
      output: ({ response }) => {
        const tree = at(response.body, "tasks", 0, "result", 0, "technologies");
        const seen = new Set<string>();
        const found: { name: string; category: string }[] = [];
        if (tree && typeof tree === "object" && !Array.isArray(tree)) {
          for (const [group, sub] of Object.entries(tree)) {
            if (!sub || typeof sub !== "object" || Array.isArray(sub)) continue;
            for (const [cat, list] of Object.entries(sub)) {
              if (!Array.isArray(list)) continue;
              for (const tech of list) {
                if (typeof tech !== "string" || tech === "" || seen.has(tech))
                  continue;
                seen.add(tech);
                found.push({ name: tech, category: `${group}/${cat}` });
              }
            }
          }
        }
        return { technologies: found };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "tasks", 0, "status_code") === 40102 ||
        (response.status === 200 &&
          at(response.body, "tasks", 0, "status_code") === 20000 &&
          !filled(at(response.body, "tasks", 0, "result", 0, "technologies"))),
    },
  },
  "keywords-data-google-trends-explore-live": {
    capability: {
      name: "google.trends.interest",
      input: (asked) => ({
        body: [
          {
            keywords: [String(asked.query)],
            ...(typeof asked.country === "string" &&
            COUNTRY_LOCATIONS[asked.country] !== undefined
              ? { location_code: COUNTRY_LOCATIONS[asked.country] }
              : {}),
          },
        ],
      }),
      output: ({ input, response }) => {
        const graph = listOf(
          at(response.body, "tasks", 0, "result", 0, "items"),
        ).find((item) => at(item, "type") === "google_trends_graph");
        const points = listOf(at(graph, "data")).flatMap((pt) => {
          const from = textOf(at(pt, "date_from"));
          const val = num(at(pt, "values", 0));
          if (from === undefined || val === undefined) return [];
          const ts = wholeOf(at(pt, "timestamp"));
          return [
            {
              date: from,
              ...(ts === undefined ? {} : { timestamp: isoOf(ts * 1000) }),
              value: val,
            },
          ];
        });
        return { query: String(input.query), points };
      },
    },
    noResult: itemless,
  },
  "merchant-amazon-products-live-advanced": {
    capability: {
      name: "amazon.products.search",
      input: (asked) => ({
        body: [
          {
            keyword: asked.query,
            location_code:
              COUNTRY_LOCATIONS[String(asked.country ?? "US")] ?? 2840,
            language_code: "en_US",
            depth: typeof asked.limit === "number" ? asked.limit : 20,
          },
        ],
      }),
      output: ({ response }) => ({
        products: entries(
          listOf(at(response.body, "tasks", 0, "result", 0, "items")).filter(
            (i) => at(i, "type") === "amazon_serp",
          ),
          (item) => {
            const asin = textOf(at(item, "data_asin"));
            const bought = at(item, "bought_past_month");
            return {
              asin,
              title: textOf(at(item, "title")),
              url:
                textOf(at(item, "url")) ??
                (asin === undefined
                  ? undefined
                  : `https://www.amazon.com/dp/${asin}`),
              price: num(at(item, "price_from")),
              currency: textOf(at(item, "currency")),
              rating: num(at(item, "rating", "value")),
              ratings_count: wholeOf(at(item, "rating", "votes_count")),
              bought_past_month:
                typeof bought === "number" ? String(bought) : textOf(bought),
              is_best_seller:
                typeof at(item, "is_best_seller") === "boolean"
                  ? at(item, "is_best_seller")
                  : undefined,
              image_url: textOf(at(item, "image_url")),
            };
          },
          ["asin", "title", "url"],
        ),
      }),
    },
    noResult: itemless,
  },
  "merchant-amazon-asin-live-advanced": {
    capability: {
      name: "amazon.product.get",
      input: (asked) => {
        const code = String(asked.country ?? "US").toUpperCase();
        const market = AMAZON_MARKETPLACES[code];
        if (market === undefined) {
          return decline(
            `does not cover Amazon marketplace ${code}`,
            "country",
          );
        }
        return {
          body: [
            {
              asin: asked.asin,
              location_code: market.location_code,
              language_code: market.language_code,
            },
          ],
        };
      },
      output: ({ input, response }) => {
        const code = String(input.country ?? "US").toUpperCase();
        const host = AMAZON_MARKETPLACES[code]?.host ?? "amazon.com";
        const result = at(response.body, "tasks", 0, "result", 0);
        const item =
          listOf(at(result, "items")).find(
            (i) => at(i, "type") === "amazon_product_info",
          ) ?? at(result, "items", 0);
        const asin = textOf(at(item, "data_asin")) ?? String(input.asin);
        const rawAuthor = textOf(at(item, "author"));
        const brand =
          rawAuthor === undefined
            ? undefined
            : rawAuthor
                .replace(/^Visit the\s+/i, "")
                .replace(/\s+Store$/i, "")
                .trim() || rawAuthor;
        return {
          asin,
          title: textOf(at(item, "title")),
          url:
            textOf(at(result, "check_url")) ?? `https://www.${host}/dp/${asin}`,
          brand,
          price: num(at(item, "price_from")),
          currency: textOf(at(item, "currency")),
          rating: num(at(item, "rating", "value")),
          ratings_count: wholeOf(at(item, "rating", "votes_count")),
          image_url: textOf(at(item, "image_url")),
        };
      },
    },
    noResult: itemless,
  },
  "merchant-amazon-sellers-live-advanced": {
    capability: {
      name: "amazon.product.offers",
      input: (asked) => {
        const code = String(asked.country ?? "US").toUpperCase();
        const market = AMAZON_MARKETPLACES[code];
        if (market === undefined) {
          return decline(
            `does not cover Amazon marketplace ${code}`,
            "country",
          );
        }
        return {
          body: [
            {
              asin: asked.asin,
              location_code: market.location_code,
              language_code: market.language_code,
            },
          ],
        };
      },
      output: ({ input, response }) => {
        const result = at(response.body, "tasks", 0, "result", 0);
        const asin = textOf(at(result, "asin")) ?? String(input.asin);
        const offers = listOf(at(result, "items")).flatMap((item) => {
          const sellerName = textOf(at(item, "seller_name"));
          const price = num(at(item, "price", "current"));
          if (sellerName === undefined || price === undefined) return [];
          const sellerUrl = textOf(at(item, "seller_url"));
          const sellerId =
            sellerUrl === undefined
              ? undefined
              : /[?&]seller=([A-Z0-9]+)/i.exec(sellerUrl)?.[1];
          const shipsFrom = textOf(at(item, "ships_from"));
          const isFba =
            (sellerUrl !== undefined &&
              /[?&]isAmazonFulfilled=1\b/.test(sellerUrl)) ||
            (shipsFrom !== undefined && /^amazon/i.test(shipsFrom));
          const deliveryPrice =
            num(at(item, "delivery_info", "delivery_price", "current")) ??
            num(at(item, "delivery_info", "delivery_price"));
          return [
            {
              seller_name: sellerName,
              seller_id: sellerId,
              price,
              currency: textOf(at(item, "price", "currency")),
              shipping_price: deliveryPrice,
              condition: textOf(at(item, "condition")),
              is_fba: isFba,
              is_buy_box:
                at(item, "type") === "amazon_seller_main_item"
                  ? true
                  : undefined,
              seller_rating: num(at(item, "rating", "value")),
              seller_ratings_count: wholeOf(at(item, "rating", "votes_count")),
            },
          ];
        });
        return { asin, offers };
      },
    },
    noResult: itemless,
  },
  "dataforseo-labs-amazon-bulk-search-volume-live": {
    capability: {
      name: "amazon.keywords.volume",
      input: (asked) => {
        const code = String(asked.country ?? "US").toUpperCase();
        const market = AMAZON_LABS_VOLUME_MARKETPLACES[code];
        if (market === undefined) {
          return decline(
            `does not cover Amazon Labs search volume for ${code}`,
            "country",
          );
        }
        return {
          body: [
            {
              keywords: asked.keywords,
              location_code: market.location_code,
              language_code: market.language_code,
            },
          ],
        };
      },
      output: ({ response }) => ({
        keywords: entries(
          at(response.body, "tasks", 0, "result", 0, "items"),
          (item) => ({
            keyword: textOf(at(item, "keyword")),
            search_volume: wholeOf(at(item, "search_volume")),
          }),
          ["keyword"],
          100,
        ),
      }),
    },
    noResult: itemless,
  },
  "dataforseo-labs-amazon-related-keywords-live": {
    capability: {
      name: "amazon.keywords.ideas",
      input: (asked) => {
        const code = String(asked.country ?? "US").toUpperCase();
        const market = AMAZON_LABS_ASIN_MARKETPLACES[code];
        if (market === undefined) {
          return decline(
            `does not cover Amazon Labs related keywords for ${code}`,
            "country",
          );
        }
        return {
          body: [
            {
              keyword: asked.keyword,
              location_code: market.location_code,
              language_code: market.language_code,
              limit: typeof asked.limit === "number" ? asked.limit : 20,
            },
          ],
        };
      },
      output: ({ response }) => ({
        keywords: entries(
          at(response.body, "tasks", 0, "result", 0, "items"),
          (item) => ({
            keyword: textOf(at(item, "keyword_data", "keyword")),
            search_volume: wholeOf(
              at(item, "keyword_data", "keyword_info", "search_volume"),
            ),
          }),
          ["keyword"],
        ),
      }),
    },
    noResult: itemless,
  },
  "dataforseo-labs-amazon-ranked-keywords-live": {
    capability: {
      name: "amazon.product.keywords",
      input: (asked) => {
        const code = String(asked.country ?? "US").toUpperCase();
        const market = AMAZON_LABS_ASIN_MARKETPLACES[code];
        if (market === undefined) {
          return decline(
            `does not cover Amazon Labs ranked keywords for ${code}`,
            "country",
          );
        }
        return {
          body: [
            {
              asin: asked.asin,
              location_code: market.location_code,
              language_code: market.language_code,
              limit: typeof asked.limit === "number" ? asked.limit : 20,
            },
          ],
        };
      },
      output: ({ input, response }) => ({
        asin: String(input.asin),
        keywords: entries(
          at(response.body, "tasks", 0, "result", 0, "items"),
          (item) => ({
            keyword: textOf(at(item, "keyword_data", "keyword")),
            position: wholeOf(
              at(item, "ranked_serp_element", "serp_item", "rank_group"),
            ),
            search_volume: wholeOf(
              at(item, "keyword_data", "keyword_info", "search_volume"),
            ),
          }),
          ["keyword"],
        ),
      }),
    },
    noResult: itemless,
  },
  "dataforseo-labs-amazon-product-competitors-live": {
    capability: {
      name: "amazon.product.competitors",
      input: (asked) => {
        const code = String(asked.country ?? "US").toUpperCase();
        const market = AMAZON_LABS_ASIN_MARKETPLACES[code];
        if (market === undefined) {
          return decline(
            `does not cover Amazon Labs product competitors for ${code}`,
            "country",
          );
        }
        return {
          body: [
            {
              asin: asked.asin,
              location_code: market.location_code,
              language_code: market.language_code,
              // Request one extra row because DataForSEO includes the target ASIN itself first.
              limit: Math.min(
                1000,
                (typeof asked.limit === "number" ? asked.limit : 20) + 1,
              ),
            },
          ],
        };
      },
      output: ({ input, response }) => {
        const targetAsin = String(input.asin).toUpperCase();
        const competitors = listOf(
          at(response.body, "tasks", 0, "result", 0, "items"),
        ).flatMap((item) => {
          const asin = textOf(at(item, "asin"));
          if (asin === undefined || asin.toUpperCase() === targetAsin) {
            return [];
          }
          const org = at(item, "full_metrics", "amazon_serp");
          return [
            {
              asin,
              intersections: wholeOf(at(item, "intersections")),
              avg_position: num(at(item, "avg_position")),
              ranked_keywords: wholeOf(at(org, "count")),
              search_volume: wholeOf(at(org, "search_volume")),
            },
          ];
        });
        return { asin: String(input.asin), competitors };
      },
    },
    noResult: itemless,
  },
  "business-data-trustpilot-search-task-post": {
    effect: "read",
    async: {
      task: ({ response }) =>
        at(response.body, "tasks", 0, "status_code") === 20100
          ? (textOf(at(response.body, "tasks", 0, "id")) ?? null)
          : null,
      poll: {
        operation: "business-data-trustpilot-search-task-get",
        input: ({ task }) => ({ path: { id: task } }),
      },
      state: ({ response }) => {
        const code = at(response.body, "tasks", 0, "status_code");
        return typeof code === "number" ? String(code) : null;
      },
      succeeded: ["20000", "40102"],
      failed: ["40000", "40501", "50000"],
      interval: 3,
    },
    capability: {
      name: "trustpilot.businesses.search",
      input: (asked) => ({
        body: [
          {
            keyword: String(asked.query),
            ...(typeof asked.limit === "number" ? { depth: asked.limit } : {}),
          },
        ],
      }),
      output: ({ response }) => ({
        businesses: entries(
          at(response.body, "tasks", 0, "result", 0, "items"),
          (item) => ({
            title: textOf(at(item, "title")),
            domain: textOf(at(item, "domain")),
            url: textOf(at(item, "url")),
            rating: num(at(item, "rating", "value")),
            reviews_count: wholeOf(at(item, "reviews_count")),
          }),
          ["title", "domain"],
        ),
      }),
    },
    noResult: itemless,
  },
  "business-data-trustpilot-reviews-task-post": {
    effect: "read",
    async: {
      task: ({ response }) =>
        at(response.body, "tasks", 0, "status_code") === 20100
          ? (textOf(at(response.body, "tasks", 0, "id")) ?? null)
          : null,
      poll: {
        operation: "business-data-trustpilot-reviews-task-get",
        input: ({ task }) => ({ path: { id: task } }),
      },
      state: ({ response }) => {
        const code = at(response.body, "tasks", 0, "status_code");
        return typeof code === "number" ? String(code) : null;
      },
      succeeded: ["20000", "40102"],
      failed: ["40000", "40501", "50000"],
      interval: 3,
    },
    capability: {
      name: "trustpilot.reviews.list",
      input: (asked) => ({
        body: [
          {
            domain: targetOf(String(asked.domain)),
            ...(typeof asked.sort_by === "string"
              ? { sort_by: asked.sort_by }
              : {}),
            ...(typeof asked.limit === "number" ? { depth: asked.limit } : {}),
          },
        ],
      }),
      output: ({ input, response }) => {
        const result = at(response.body, "tasks", 0, "result", 0);
        const title = textOf(at(result, "title"));
        const rating = num(at(result, "rating", "value"));
        const reviewsCount = wholeOf(at(result, "reviews_count"));
        return {
          domain:
            textOf(at(result, "domain")) ?? targetOf(String(input.domain)),
          ...(title === undefined ? {} : { title }),
          ...(rating === undefined ? {} : { rating }),
          ...(reviewsCount === undefined
            ? {}
            : { reviews_count: reviewsCount }),
          reviews: listOf(at(result, "items")).flatMap((item) => {
            const itemRating = num(at(item, "rating", "value"));
            if (itemRating === undefined) return [];
            const itemTitle = textOf(at(item, "title"));
            const text = textOf(at(item, "review_text"));
            const verified = at(item, "verified");
            const language = textOf(at(item, "language"));
            const publishedAt = textOf(at(item, "timestamp"));
            const url = textOf(at(item, "url"));
            const author = textOf(at(item, "user_profile", "name"));
            const authorLocation = textOf(at(item, "user_profile", "location"));
            return [
              {
                ...(itemTitle === undefined ? {} : { title: itemTitle }),
                ...(text === undefined ? {} : { text }),
                rating: itemRating,
                ...(typeof verified === "boolean" ? { verified } : {}),
                ...(language === undefined ? {} : { language }),
                ...(publishedAt === undefined
                  ? {}
                  : { published_at: publishedAt }),
                ...(url === undefined ? {} : { url }),
                ...(author === undefined ? {} : { author }),
                ...(authorLocation === undefined
                  ? {}
                  : { author_location: authorLocation }),
              },
            ];
          }),
        };
      },
    },
    noResult: itemless,
  },
};

const AMAZON_LABS_VOLUME_MARKETPLACES: Readonly<
  Record<
    string,
    { readonly location_code: number; readonly language_code: string }
  >
> = {
  US: { location_code: 2840, language_code: "en" },
  GB: { location_code: 2826, language_code: "en" },
  UK: { location_code: 2826, language_code: "en" },
  CA: { location_code: 2124, language_code: "en" },
  AU: { location_code: 2036, language_code: "en" },
  DE: { location_code: 2276, language_code: "de" },
  AT: { location_code: 2040, language_code: "de" },
  FR: { location_code: 2250, language_code: "fr" },
  IT: { location_code: 2380, language_code: "it" },
  ES: { location_code: 2724, language_code: "es" },
  MX: { location_code: 2484, language_code: "es" },
  NL: { location_code: 2528, language_code: "nl" },
  IN: { location_code: 2356, language_code: "en" },
  SG: { location_code: 2702, language_code: "en" },
  EG: { location_code: 2818, language_code: "ar" },
  SA: { location_code: 2682, language_code: "ar" },
  AE: { location_code: 2784, language_code: "ar" },
};

const AMAZON_LABS_ASIN_MARKETPLACES: Readonly<
  Record<
    string,
    { readonly location_code: number; readonly language_code: string }
  >
> = {
  US: { location_code: 2840, language_code: "en" },
  EG: { location_code: 2818, language_code: "ar" },
  SA: { location_code: 2682, language_code: "ar" },
  AE: { location_code: 2784, language_code: "ar" },
};

const AMAZON_MARKETPLACES: Readonly<
  Record<
    string,
    {
      readonly location_code: number;
      readonly language_code: string;
      readonly host: string;
    }
  >
> = {
  US: { location_code: 2840, language_code: "en_US", host: "amazon.com" },
  GB: { location_code: 2826, language_code: "en_GB", host: "amazon.co.uk" },
  UK: { location_code: 2826, language_code: "en_GB", host: "amazon.co.uk" },
  DE: { location_code: 2276, language_code: "de_DE", host: "amazon.de" },
  FR: { location_code: 2250, language_code: "fr_FR", host: "amazon.fr" },
  IT: { location_code: 2380, language_code: "it_IT", host: "amazon.it" },
  ES: { location_code: 2724, language_code: "es_ES", host: "amazon.es" },
  JP: { location_code: 2392, language_code: "ja_JP", host: "amazon.co.jp" },
  CA: { location_code: 2124, language_code: "en_US", host: "amazon.ca" },
  AU: { location_code: 2036, language_code: "en_AU", host: "amazon.com.au" },
  IN: { location_code: 2356, language_code: "en_IN", host: "amazon.in" },
  MX: { location_code: 2484, language_code: "es_MX", host: "amazon.com.mx" },
  BR: { location_code: 2076, language_code: "pt_BR", host: "amazon.com.br" },
  NL: { location_code: 2528, language_code: "nl_NL", host: "amazon.nl" },
  PL: { location_code: 2616, language_code: "pl_PL", host: "amazon.pl" },
  BE: { location_code: 2056, language_code: "fr_FR", host: "amazon.com.be" },
  SG: { location_code: 2702, language_code: "en_US", host: "amazon.sg" },
  AE: { location_code: 2784, language_code: "ar_AE", host: "amazon.ae" },
  TR: { location_code: 2792, language_code: "tr_TR", host: "amazon.com.tr" },
};
