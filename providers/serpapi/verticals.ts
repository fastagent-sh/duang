import {
  at,
  filled,
  type OperationDefinition,
} from "@duang-ai/engine/definition";
import { entries, isoOf, num, textOf, wholeOf } from "../serve";
import { engineOperation } from "./engine";

const LANGUAGE = { type: "string", minLength: 2, maxLength: 5 } as const;
const COUNTRY = { type: "string", minLength: 2, maxLength: 2 } as const;
const TEXT = { type: "string", minLength: 1 } as const;
// What most engines take to say where from and in what language the search is made.
const LOCALE = {
  location: TEXT,
  google_domain: TEXT,
  gl: COUNTRY,
  hl: LANGUAGE,
} as const;

export const verticalOperations: readonly OperationDefinition[] = [
  engineOperation({
    name: "news-search",
    engine: "google_news",
    summary:
      "Google News stories for a query, a topic or a publisher, as JSON.",
    description:
      "Returns the stories Google News shows: title, source, link, date and thumbnail. Ask by `q`, or by one of the tokens that the answer itself gives for its topics, sections, publications and stories (`topic_token`, `section_token`, `publication_token`, `story_token`: the full coverage of one story), or by `kgmid` for the news of an entity, which can be used alone. `q` and the tokens cannot be used together, and `section_token` goes with a topic or a publication. Give `gl` and `hl` for the country and the language.",
    examples: [
      { input: { q: "coffee" } },
      { input: { q: "kaffee", gl: "de", hl: "de" } },
    ],
    // A story that has several articles under it has none of its own, and is left out.
    capability: {
      name: "news.search",
      input: (asked) => ({ q: asked.query }),
      output: ({ response }) => ({
        results: entries(
          at(response.body, "news_results"),
          (item) => ({
            url: at(item, "link"),
            title: textOf(at(item, "title")),
            source: textOf(at(item, "source", "name")),
            published_at: isoOf(at(item, "iso_date")),
          }),
          ["url", "title"],
        ),
      }),
    },
    properties: {
      q: TEXT,
      gl: COUNTRY,
      hl: LANGUAGE,
      topic_token: TEXT,
      section_token: TEXT,
      publication_token: TEXT,
      story_token: TEXT,
      kgmid: TEXT,
    },
    results: {
      key: "news_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          position: { type: "integer" },
          title: { type: "string" },
          link: { type: "string" },
          date: { type: "string" },
        },
        required: ["title"],
      },
    },
  }),
  engineOperation({
    name: "shopping-search",
    engine: "google_shopping",
    summary: "Products on Google Shopping for a query, as JSON.",
    description:
      "Returns the products Google Shopping lists, around forty: title, price, seller, rating and the link to the product. `min_price` and `max_price` bound the price, `sort_by` is `1` for the lowest price first and `2` for the highest, and `free_shipping`, `on_sale` and `small_business` filter. Give `gl` and `hl` for the country and the language, and `location` for a place.",
    notes: [
      "Google Shopping has one page of results: there is no next page to ask for.",
    ],
    examples: [
      { input: { q: "coffee beans" } },
      {
        input: {
          q: "coffee beans",
          min_price: 5,
          max_price: 30,
          sort_by: "1",
          free_shipping: true,
        },
      },
    ],
    properties: {
      q: TEXT,
      ...LOCALE,
      min_price: { type: "integer", minimum: 0 },
      max_price: { type: "integer", minimum: 0 },
      sort_by: { enum: ["1", "2"] },
      free_shipping: { type: "boolean" },
      on_sale: { type: "boolean" },
      small_business: { type: "boolean" },
      device: { enum: ["desktop", "tablet", "mobile"] },
    },
    required: ["q"],
    // The link is the address of Google's own page for the product. The price is given as text
    // with its symbol, so only the number of it is told.
    capability: {
      name: "products.search",
      input: (asked) => ({ q: asked.query }),
      output: ({ response }) => ({
        results: entries(
          at(response.body, "shopping_results"),
          (item) => ({
            title: textOf(at(item, "title")),
            url: textOf(at(item, "product_link")),
            merchant: textOf(at(item, "source")),
            price: num(at(item, "extracted_price")),
            image_url: textOf(at(item, "thumbnail")),
          }),
          ["title", "url"],
        ),
      }),
    },
    results: {
      key: "shopping_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          position: { type: "integer" },
          title: { type: "string" },
          product_link: { type: "string" },
          price: { type: "string" },
        },
        required: ["title"],
      },
    },
  }),
  engineOperation({
    name: "images-search",
    engine: "google_images",
    summary: "Google Images results for a query, as JSON.",
    description:
      "Returns the images Google shows, up to a hundred a page: title, the page it is on, the thumbnail and the original image address. Narrow by time with `period_unit` and `period_value` (the last 3 weeks is `w` and `3`) or with `start_date` and `end_date` as `YYYYMMDD`, and by shape with `imgar`. The `next_page` of the answer is the request for the next page.",
    examples: [
      { input: { q: "coffee" } },
      { input: { q: "coffee", period_unit: "w", period_value: 3, imgar: "w" } },
    ],
    capability: {
      name: "images.search",
      input: (asked) => ({ q: asked.query }),
      output: ({ response }) => ({
        results: entries(
          at(response.body, "images_results"),
          (item) => ({
            image_url: textOf(at(item, "original")),
            page_url: textOf(at(item, "link")),
            title: textOf(at(item, "title")),
            width: wholeOf(at(item, "original_width")),
            height: wholeOf(at(item, "original_height")),
            thumbnail_url: textOf(at(item, "thumbnail")),
          }),
          ["image_url"],
        ),
      }),
    },
    properties: {
      q: TEXT,
      ...LOCALE,
      period_unit: { enum: ["s", "n", "h", "d", "w", "m", "y"] },
      period_value: { type: "integer", minimum: 1 },
      start_date: { type: "string", pattern: "^[0-9]{8}$" },
      end_date: { type: "string", pattern: "^[0-9]{8}$" },
      imgar: { enum: ["s", "t", "w", "xw"] },
      ijn: { type: "integer", minimum: 0 },
    },
    required: ["q"],
    rules: {
      // SerpApi refuses `period_unit` without its value.
      dependentRequired: { period_unit: ["period_value"] },
    },
    results: {
      key: "images_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          position: { type: "integer" },
          title: { type: "string" },
          link: { type: "string" },
          original: { type: "string" },
          thumbnail: { type: "string" },
        },
        required: ["title"],
      },
    },
    pagination: { by: "ijn", step: 1 },
  }),
  engineOperation({
    name: "videos-search",
    engine: "google_videos",
    summary: "Google Videos results for a query, as JSON.",
    description:
      "Returns the videos Google shows: title, link, the site, the duration and a snippet. Give `gl` and `hl` for the country and the language, `lr` to limit the languages (`lang_fr|lang_de`), and `location` for a place. Pages are of ten, and the `next_page` of the answer is the request for the next.",
    examples: [
      { input: { q: "coffee" } },
      { input: { q: "kaffee", gl: "de", hl: "de", lr: "lang_de" } },
    ],
    properties: {
      q: TEXT,
      ...LOCALE,
      lr: { type: "string", pattern: "^lang_[a-z]{2}(\\|lang_[a-z]{2})*$" },
      safe: { enum: ["active", "off"] },
      start: { type: "integer", minimum: 0 },
    },
    required: ["q"],
    results: {
      key: "video_results",
      kind: "array",
      item: {
        type: "object",
        properties: {
          position: { type: "integer" },
          title: { type: "string" },
          link: { type: "string" },
          duration: { type: "string" },
        },
        required: ["title", "link"],
      },
    },
    // Its answer carries no pagination of its own: there is a next page while there are videos.
    pagination: {
      by: "start",
      step: 10,
      more: ({ response }) => filled(at(response.body, "video_results")),
    },
  }),
];
