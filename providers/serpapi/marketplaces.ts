import { at, type OperationDefinition } from "@duang-ai/engine/definition";
import { entries, listOf, num, textOf, wholeOf } from "../serve";
import { engineOperation } from "./engine";

const TEXT = { type: "string", minLength: 1 } as const;

const FLIGHT_CLASS: Readonly<Record<string, string>> = {
  economy: "1",
  premium_economy: "2",
  business: "3",
  first: "4",
};

const FLIGHT_STOPS: Readonly<Record<string, string>> = {
  any: "0",
  nonstop: "1",
  one_or_fewer: "2",
  two_or_fewer: "3",
};

const EBAY_CONDITION: Readonly<Record<string, string>> = {
  new: "1000",
  refurbished: "2000",
  used: "3000",
};

const EBAY_SORT: Readonly<Record<string, string>> = {
  best_match: "12",
  price_asc: "15",
  price_desc: "16",
  newly_listed: "10",
};

const YELP_SORT: Readonly<Record<string, string>> = {
  recommended: "recommended",
  rating: "rating",
  review_count: "review_count",
};

const TRIPADVISOR_SSRC: Readonly<Record<string, string>> = {
  all: "a",
  hotels: "h",
  restaurants: "e",
  things_to_do: "A",
  vacation_rentals: "v",
  destinations: "g",
};

export const marketplaceOperations: readonly OperationDefinition[] = [
  engineOperation({
    name: "ebay-search",
    engine: "ebay",
    summary: "eBay product listings for a keyword, as JSON.",
    description:
      "Searches eBay active or sold listings (`_nkw`, `show_only=Sold`, `LH_ItemCondition`, `_sop`) and returns title, URL, extracted price, condition, shipping, quantity sold, and seller feedback.",
    examples: [
      { input: { _nkw: "coffee" } },
      { input: { _nkw: "coffee machine", show_only: "Sold", _sop: "15" } },
    ],
    properties: {
      _nkw: TEXT,
      ebay_domain: TEXT,
      show_only: TEXT,
      LH_ItemCondition: TEXT,
      _sop: TEXT,
      _pgn: { type: "integer", minimum: 1 },
      _ipg: { type: "integer", minimum: 1, maximum: 200 },
    },
    required: ["_nkw"],
    capability: {
      name: "ebay.products.search",
      input: (asked) => ({
        _nkw: asked.query,
        show_only: asked.sold === true ? "Sold" : undefined,
        LH_ItemCondition:
          typeof asked.condition === "string"
            ? EBAY_CONDITION[asked.condition]
            : undefined,
        _sop:
          typeof asked.sort === "string" ? EBAY_SORT[asked.sort] : undefined,
        _pgn: typeof asked.page === "number" ? asked.page : undefined,
      }),
      output: ({ response }) => ({
        products: entries(
          at(response.body, "organic_results"),
          (item) => ({
            product_id: textOf(at(item, "product_id")),
            title: textOf(at(item, "title")),
            url: textOf(at(item, "link")),
            price:
              num(at(item, "price", "extracted")) ??
              num(at(item, "price", "from", "extracted")),
            old_price: num(at(item, "old_price", "extracted")),
            condition: textOf(at(item, "condition")),
            shipping: textOf(at(item, "shipping")),
            returns: textOf(at(item, "returns")),
            buying_format:
              textOf(at(item, "buying_format_text")) ??
              textOf(at(item, "buying_format")),
            quantity_sold: wholeOf(at(item, "extracted_quantity_sold")),
            seller_username: textOf(at(item, "seller", "username")),
            seller_feedback_pct: num(
              at(item, "seller", "positive_feedback_in_percentage"),
            ),
            image_url: textOf(at(item, "thumbnail")),
          }),
          ["title", "url"],
        ),
      }),
    },
    pagination: { by: "_pgn", step: 1, first: 1 },
    results: {
      key: "organic_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          product_id: { type: "string" },
          title: { type: "string" },
          link: { type: "string" },
        },
        required: ["title", "link"],
      },
    },
  }),
  engineOperation({
    name: "walmart-search",
    engine: "walmart",
    summary: "Walmart product search results for a keyword, as JSON.",
    description:
      "Searches Walmart product listings (`query`, `sort`, `page`) and returns item ID, title, product URL, offer price, currency, rating, review count, seller name, shipping flags, and stock availability.",
    examples: [
      { input: { query: "coffee" } },
      { input: { query: "air fryer", sort: "best_seller", page: 1 } },
    ],
    properties: {
      query: TEXT,
      sort: {
        enum: [
          "best_match",
          "best_seller",
          "price_low",
          "price_high",
          "rating_high",
        ],
      },
      page: { type: "integer", minimum: 1 },
      min_price: { type: "number", minimum: 0 },
      max_price: { type: "number", minimum: 0 },
    },
    required: ["query"],
    capability: {
      name: "walmart.products.search",
      input: (asked) => ({
        query: asked.query,
        sort: asked.sort,
        page: asked.page,
      }),
      output: ({ response }) => ({
        products: entries(
          at(response.body, "organic_results"),
          (item) => {
            const outOfStock = at(item, "out_of_stock");
            const freeShipping = at(item, "free_shipping");
            return {
              product_id:
                textOf(at(item, "us_item_id")) ??
                textOf(at(item, "product_id")),
              title: textOf(at(item, "title")),
              url: textOf(at(item, "product_page_url")),
              price: num(at(item, "primary_offer", "offer_price")),
              currency: textOf(at(item, "primary_offer", "currency")),
              rating: num(at(item, "rating")),
              ratings_count: wholeOf(at(item, "reviews")),
              seller_name: textOf(at(item, "seller_name")),
              out_of_stock:
                typeof outOfStock === "boolean" ? outOfStock : undefined,
              free_shipping:
                typeof freeShipping === "boolean" ? freeShipping : undefined,
              image_url: textOf(at(item, "thumbnail")),
            };
          },
          ["title", "url"],
        ),
      }),
    },
    pagination: { by: "page", step: 1, first: 1 },
    results: {
      key: "organic_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          us_item_id: { type: "string" },
          title: { type: "string" },
          product_page_url: { type: "string" },
        },
        required: ["title", "product_page_url"],
      },
    },
  }),
  engineOperation({
    name: "yelp-search",
    engine: "yelp",
    summary: "Yelp local business search results, as JSON.",
    description:
      "Searches Yelp businesses (`find_desc`, `find_loc`, `sortby`, `start`) and returns place IDs, names, links, ratings, review counts, price tiers, categories, addresses, open state, and coordinates.",
    examples: [{ input: { find_desc: "Coffee", find_loc: "New York, NY" } }],
    properties: {
      find_desc: TEXT,
      find_loc: TEXT,
      sortby: { enum: ["recommended", "rating", "review_count"] },
      start: { type: "integer", minimum: 0 },
    },
    required: ["find_desc", "find_loc"],
    capability: {
      name: "yelp.businesses.search",
      input: (asked) => ({
        find_desc: asked.query,
        find_loc: asked.location,
        sortby:
          typeof asked.sort === "string" ? YELP_SORT[asked.sort] : undefined,
        start: asked.start,
      }),
      output: ({ response }) => ({
        businesses: entries(
          at(response.body, "organic_results"),
          (item) => {
            const placeIds = listOf(at(item, "place_ids"))
              .map((id) => textOf(id))
              .filter((id): id is string => id !== undefined);
            const categories = listOf(at(item, "categories"))
              .map((cat) => textOf(at(cat, "title")))
              .filter((cat): cat is string => cat !== undefined);
            return {
              place_id: placeIds[0],
              title: textOf(at(item, "title")),
              url: textOf(at(item, "link")),
              rating: num(at(item, "rating")),
              reviews_count: wholeOf(at(item, "reviews")),
              price_tier: textOf(at(item, "price")),
              categories: categories.length > 0 ? categories : undefined,
              address: textOf(at(item, "address")),
              neighborhood: textOf(at(item, "neighborhoods")),
              open_state: textOf(at(item, "open_state")),
              latitude: num(at(item, "gps_coordinates", "latitude")),
              longitude: num(at(item, "gps_coordinates", "longitude")),
              image_url: textOf(at(item, "thumbnail")),
            };
          },
          ["title", "url"],
        ),
      }),
    },
    pagination: { by: "start", step: 10, first: 0 },
    results: {
      key: "organic_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          title: { type: "string" },
          link: { type: "string" },
        },
        required: ["title", "link"],
      },
    },
  }),
  engineOperation({
    name: "tripadvisor-search",
    engine: "tripadvisor",
    summary: "Tripadvisor places, hotels, and restaurants search, as JSON.",
    description:
      "Searches Tripadvisor (`q`, `ssrc`) and returns matching places with place ID, title, category type, URL, rating, review count, location, and description.",
    examples: [{ input: { q: "coffee" } }],
    properties: {
      q: TEXT,
      ssrc: { enum: ["a", "h", "e", "A", "v", "g"] },
      tripadvisor_domain: TEXT,
      limit: { type: "integer", minimum: 1, maximum: 100 },
      offset: { type: "integer", minimum: 0 },
    },
    required: ["q"],
    capability: {
      name: "tripadvisor.search",
      input: (asked) => ({
        q: asked.query,
        ssrc:
          typeof asked.place_type === "string"
            ? TRIPADVISOR_SSRC[asked.place_type]
            : undefined,
        limit: typeof asked.limit === "number" ? asked.limit : undefined,
      }),
      output: ({ response }) => ({
        places: entries(
          at(response.body, "places"),
          (item) => ({
            place_id: textOf(at(item, "place_id")),
            title: textOf(at(item, "title")),
            place_type: textOf(at(item, "place_type")),
            url: textOf(at(item, "link")),
            rating: num(at(item, "rating")),
            reviews_count: wholeOf(at(item, "reviews")),
            location: textOf(at(item, "location")),
            description: textOf(at(item, "description")),
            image_url: textOf(at(item, "thumbnail")),
          }),
          ["title", "url"],
        ),
      }),
    },
    results: {
      key: "places",
      kind: "array",
      item: {
        type: "object",
        properties: {
          place_id: { type: "string" },
          title: { type: "string" },
          link: { type: "string" },
        },
        required: ["title", "link"],
      },
    },
  }),
  engineOperation({
    name: "flights-search",
    engine: "google_flights",
    summary:
      "Google Flights itineraries, airlines, layovers, and prices, as JSON.",
    description:
      'Searches Google Flights between `departure_id` and `arrival_id` (IATA airport codes such as `SFO`, `JFK`) on `outbound_date` (`YYYY-MM-DD`), with optional `return_date` (`type: "1"` round trip, `type: "2"` one way), `currency`, `adults`, `travel_class`, and `stops`.',
    examples: [
      {
        input: {
          departure_id: "SFO",
          arrival_id: "JFK",
          outbound_date: "2027-01-08",
          type: "2",
          currency: "USD",
          hl: "en",
        },
      },
    ],
    properties: {
      departure_id: TEXT,
      arrival_id: TEXT,
      outbound_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      return_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      type: { enum: ["1", "2", "3"] },
      currency: { type: "string", minLength: 3, maxLength: 3 },
      hl: { type: "string", minLength: 2, maxLength: 5 },
      gl: { type: "string", minLength: 2, maxLength: 2 },
      adults: { type: "integer", minimum: 1, maximum: 9 },
      travel_class: { enum: ["1", "2", "3", "4"] },
      stops: { enum: ["0", "1", "2", "3"] },
      sort_by: { enum: ["1", "2", "3", "4", "5", "6"] },
    },
    required: ["departure_id", "arrival_id", "outbound_date"],
    capability: {
      name: "flights.search",
      input: (asked) => ({
        departure_id: asked.departure_id,
        arrival_id: asked.arrival_id,
        outbound_date: asked.outbound_date,
        ...(typeof asked.return_date === "string"
          ? { return_date: asked.return_date, type: "1" }
          : { type: "2" }),
        ...(typeof asked.currency === "string"
          ? { currency: asked.currency }
          : { currency: "USD" }),
        hl: "en",
        ...(typeof asked.adults === "number" ? { adults: asked.adults } : {}),
        ...(typeof asked.travel_class === "string"
          ? { travel_class: FLIGHT_CLASS[asked.travel_class] }
          : {}),
        ...(typeof asked.stops === "string"
          ? { stops: FLIGHT_STOPS[asked.stops] }
          : {}),
      }),
      output: ({ response }) => {
        const normalizeItinerary = (
          item: (typeof best)[number],
          isBest: boolean,
        ) => {
          const legs = listOf(at(item, "flights"));
          const firstLeg = legs[0];
          const lastLeg = legs[legs.length - 1];
          const airlines = [
            ...new Set(
              legs
                .map((leg) => textOf(at(leg, "airline")))
                .filter((a): a is string => a !== undefined),
            ),
          ];
          const flightNumbers = legs
            .map((leg) => textOf(at(leg, "flight_number")))
            .filter((n): n is string => n !== undefined);
          const carbonGrams = num(at(item, "carbon_emissions", "this_flight"));
          const departureAirport = textOf(
            at(firstLeg, "departure_airport", "id"),
          );
          const arrivalAirport = textOf(at(lastLeg, "arrival_airport", "id"));
          if (departureAirport === undefined || arrivalAirport === undefined) {
            return [];
          }
          const price = num(at(item, "price"));
          const totalDuration = wholeOf(at(item, "total_duration"));
          const tripType = textOf(at(item, "type"));
          const departureTime = textOf(
            at(firstLeg, "departure_airport", "time"),
          );
          const arrivalTime = textOf(at(lastLeg, "arrival_airport", "time"));
          const travelClass = textOf(at(firstLeg, "travel_class"));
          return [
            {
              ...(price === undefined ? {} : { price }),
              ...(totalDuration === undefined
                ? {}
                : { total_duration_min: totalDuration }),
              stops: Math.max(0, legs.length - 1),
              ...(tripType === undefined ? {} : { trip_type: tripType }),
              ...(airlines.length === 0 ? {} : { airlines }),
              ...(flightNumbers.length === 0
                ? {}
                : { flight_numbers: flightNumbers }),
              departure_airport: departureAirport,
              ...(departureTime === undefined
                ? {}
                : { departure_time: departureTime }),
              arrival_airport: arrivalAirport,
              ...(arrivalTime === undefined
                ? {}
                : { arrival_time: arrivalTime }),
              ...(travelClass === undefined
                ? {}
                : { travel_class: travelClass }),
              ...(carbonGrams === undefined
                ? {}
                : { carbon_kg: Math.round(carbonGrams / 1000) }),
              is_best: isBest,
            },
          ];
        };
        const best = listOf(at(response.body, "best_flights"));
        const other = listOf(at(response.body, "other_flights"));
        const flights = [
          ...best.flatMap((item) => normalizeItinerary(item, true)),
          ...other.flatMap((item) => normalizeItinerary(item, false)),
        ];
        const currency = textOf(
          at(response.body, "search_parameters", "currency"),
        );
        const lowestPrice = num(
          at(response.body, "price_insights", "lowest_price"),
        );
        const priceLevel = textOf(
          at(response.body, "price_insights", "price_level"),
        );
        return {
          ...(currency === undefined ? {} : { currency }),
          ...(lowestPrice === undefined ? {} : { lowest_price: lowestPrice }),
          ...(priceLevel === undefined ? {} : { price_level: priceLevel }),
          flights,
        };
      },
    },
    results: {
      key: "best_flights",
      kind: "array",
    },
  }),
];
