import {
  type Answered,
  at,
  type CapabilityMapping,
  type CostDefinition,
  filled,
  type Json,
  type JsonSchema,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf, parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, isoOf, listOf, num, textOf, wholeOf } from "../serve";
import mapsFixture from "./fixtures/maps.json" with { type: "json" };
import searchFixture from "./fixtures/search.json" with { type: "json" };
import { logo } from "./logo";

// Serper returns Google search results as JSON. Every response says in `credits` how many of the
// account's credits it took, which is what a call costs and what it is metered by.
//
// Checked against recorded responses (fixtures/, recorded with record.ts): the requests are built
// the way Serper accepted them, an invalid key is HTTP 403 (read as a refused credential by
// default), and a search with no results is a 200 with an empty `organic` that still costs a
// credit. A `search` took one credit whatever `num` was (10, 11, 20 and 100 were tried), and a
// `maps` took three, with places or without. `num: 100` returned the same nine results as the
// default, so what limits it is not known; Serper's documentation, or what others write of it,
// would have it cost more above ten, and it did not. Seen in use, not in fixtures: `num: 3`
// returned three results, and the `page` that the next step sets returned different results. A
// page is taken to be the last when it has no results, which Serper charges for to find out.
//
// Not established: what a page after the first of `maps` costs, and whether an account on
// another plan is charged differently. A call that cost more than was held is charged only the
// hold, and what was said is kept to be compared.
//
// One call of every other operation was recorded too, and each answered with its credits: one for
// `images`, `videos`, `news`, `places`, `scholar`, `patents`, `autocomplete` and `reviews`, two for
// `shopping` and for the scraping of a page, three for Google Lens. Serper's document says two for
// `scholar`; it took one. A call is charged what its answer says it took.
/** A list under `field` that is there and empty. */
const emptyList =
  (field: string) =>
  ({ response }: Answered): boolean => {
    const list = at(response.body, field);
    return Array.isArray(list) && list.length === 0;
  };

/** The next `page`, for as long as a page has something under `field`. */
const pages = (field: string): PaginationDefinition => ({
  next: ({ input, response }) => {
    if (!filled(at(response.body, field))) return null;
    const body = bodyOf(input);
    return {
      body: {
        ...body,
        page: (typeof body.page === "number" ? body.page : 1) + 1,
      },
    };
  },
});

/** What Serper says it took, in its own unit. */
const credits = (answered: Answered): number | null => {
  const said = at(answered.response.body, "credits");
  return typeof said === "number" ? said : null;
};

/** Where Serper says what a call cost the account it was made with. */
const COST: CostDefinition = {
  amount: credits,
  unit: "credits",
  fields: ["credits"],
};

/** Metered by the credits it takes, of which a call takes `most`. */
const metered = (most: number): UsageDefinition => ({
  meters: { credits: { estimate: () => most, count: credits } },
});

const GOOGLE = "https://google.serper.dev";
const SCRAPE = "https://scrape.serper.dev";

/** What every search of a vertical takes, where Google lets it be asked. */
const SEARCH_FIELDS = {
  q: { type: "string", minLength: 1 },
  gl: { type: "string", minLength: 1 },
  hl: { type: "string", minLength: 1 },
  location: { type: "string", minLength: 1 },
  page: { type: "integer", minimum: 1 },
} as const;

/** One vertical of Google search: its results are a list under `field`, a page at a time. */
function vertical(vertical: {
  readonly name: string;
  readonly summary: string;
  readonly description: string;
  readonly notes?: readonly string[];
  /** Where the results are in the answer. */
  readonly field: string;
  readonly credits: number;
  readonly properties?: Record<string, JsonSchema>;
  readonly capability?: CapabilityMapping;
  readonly examples: readonly { readonly body: Record<string, Json> }[];
}): OperationDefinition {
  return {
    name: vertical.name,
    meta: {
      summary: vertical.summary,
      description: vertical.description,
      notes: [
        ...(vertical.notes ?? []),
        "A page after the last one has no results and still costs credits.",
      ],
    },
    examples: vertical.examples.map((body) => ({ input: body })),
    ...(vertical.capability === undefined
      ? {}
      : { capability: vertical.capability }),
    // A POST that only reads.
    effect: "read",
    input: parameters({
      body: {
        type: "object",
        properties: { ...SEARCH_FIELDS, ...vertical.properties },
        required: ["q"],
      },
    }),
    // A miss is an empty list under a 200, and Serper took its credits for it.
    noResult: { when: emptyList(vertical.field), billed: true },
    usage: metered(vertical.credits),
    cost: COST,
    pagination: pages(vertical.field),
    output: {
      type: "object",
      properties: {
        [vertical.field]: { type: "array", items: { type: "object" } },
      },
    },
    request: { method: "POST", path: `/${vertical.name}` },
  };
}

export const serper: ProviderDefinition = {
  name: "serper",
  meta: {
    title: "Serper",
    topics: ["web", "seo"],
    kind: "data",
    logo,
    summary: "Google search results as JSON.",
    homepage: "https://serper.dev",
    ask: [
      {
        say: "Get the top Google results for “cloudflare workers”.",
        operation: "search",
        sample: sampleOf(searchFixture),
        reply:
          "## Top results for “cloudflare workers”\n\n| # | Page | What it is |\n|---|---|---|\n| 1 | **Cloudflare Workers** (cloudflare.com/products/workers) | Serverless functions that scale from zero to millions of requests |\n| 2 | **Overview · Cloudflare Workers docs** (developers.cloudflare.com/workers) | A serverless platform for building, deploying and scaling apps across Cloudflare’s global network |\n| 3 | **Pricing · Cloudflare Workers docs** (developers.cloudflare.com/workers/platform/pricing) | What the Workers Paid plan includes: Workers, Pages Functions, KV, Hyperdrive and Durable Objects usage |\n\n**People also ask**\n- What are Cloudflare workers?\n- How do I turn off a Cloudflare worker?\n- Why is Cloudflare blocking me from my website?\n\nWant me to open the docs and summarize how to get started?",
      },
      {
        say: "Find coffee shops around Chelsea in New York.",
        operation: "maps",
        sample: sampleOf(mapsFixture),
        reply:
          "## Coffee shops near Chelsea\n\n| Place | Address | Rating | Phone |\n|---|---|---|---|\n| **Gold coffee** | 491 3rd Ave | 4.9 (1,952 ratings) | not listed |\n| **Afficionado Coffee Roasters** | 750 11th Ave | 4.6 (546 ratings) | (888) 447-7401 |\n| **Blackstone Coffee Roaster** | 502 Hudson St | 4.6 (334 ratings) | (212) 989-6131 |\n\nGold coffee has the best rating and by far the most ratings. Afficionado is a stylish cafe with single-origin coffee, baked goods and breakfast, open 7 AM to 5 PM on weekdays.\n\nWant me to check the opening hours of the other two?",
      },
    ],
    keySource: {
      url: "https://serper.dev/api-key",
      steps: ["Sign in to Serper and open the API key page.", "Copy your key."],
    },
  },
  hosts: [GOOGLE, SCRAPE],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "header", name: "X-API-KEY", value: "{key}" }] },
  operations: [
    {
      name: "search",
      meta: {
        summary: "The top Google web search results for a query, as JSON.",
        description:
          "Searches Google and returns the organic results: title, link, snippet and position of each. Give `gl` and `hl` for the country and the language, `location` for a place, `tbs` to bound the time (`qdr:d` for the last day, `qdr:w` the week, `qdr:m` the month, `qdr:y` the year), and `num` for how many results; Serper may return fewer than asked. The `next_page` of the answer is the request for the next `page`.",
        notes: [
          "A search takes one Serper credit, including one that finds nothing, and `num` does not change that.",
          "A page after the last one has no results and still costs a credit.",
        ],
      },
      examples: [
        { input: { body: { q: "coffee roasters" } } },
        {
          input: {
            body: {
              q: "coffee roasters",
              gl: "de",
              hl: "de",
              location: "Berlin, Germany",
              num: 5,
            },
          },
        },
      ],
      capability: {
        name: "google.serp.organic",
        input: (asked) => ({
          body: {
            q: asked.query,
            gl: asked.country,
            hl: asked.language,
            location: asked.location,
          },
        }),
        output: ({ response }) => ({ results: at(response.body, "organic") }),
      },
      // A POST that only reads.
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: {
            q: { type: "string", minLength: 1 },
            gl: { type: "string", minLength: 1 },
            hl: { type: "string", minLength: 1 },
            location: { type: "string", minLength: 1 },
            num: { type: "integer", minimum: 1 },
            page: { type: "integer", minimum: 1 },
            tbs: { type: "string", minLength: 1 },
            autocorrect: { type: "boolean" },
          },
          required: ["q"],
        },
      }),
      // A miss is an empty list under a 200, and Serper charged a credit for it.
      noResult: { when: emptyList("organic"), billed: true },
      usage: metered(1),
      cost: COST,
      // The next page is the next `page`, for as long as a page has results.
      pagination: pages("organic"),
      // Only what every recorded success had; Serper adds sections (knowledge graph, answer box)
      // that appear for some queries.
      output: {
        type: "object",
        properties: {
          organic: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                link: { type: "string" },
                snippet: { type: "string" },
                position: { type: "integer" },
              },
              required: ["title", "link"],
            },
          },
        },
        required: ["organic"],
      },
      request: {
        method: "POST",
        path: "/search",
      },
    },
    {
      name: "maps",
      meta: {
        summary: "Google Maps places for a query, as JSON.",
        description:
          "Searches Google Maps and returns the places it finds: title, address, rating, coordinates, category, phone, website and the identifiers of each. Give `ll` to search around a point: `@` then latitude, longitude and a zoom, such as `@40.7455096,-74.0083012,14z`; `gl` and `hl` are the country and the language. The `next_page` of the answer is the request for the next `page`.",
        notes: [
          "A search takes three Serper credits, including one that finds no place.",
        ],
      },
      examples: [
        { input: { body: { q: "coffee" } } },
        {
          input: {
            body: {
              q: "coffee",
              ll: "@40.7455096,-74.0083012,14z",
              gl: "us",
              hl: "en",
            },
          },
        },
      ],
      capability: {
        name: "google.serp.maps",
        input: (asked) => ({
          body: {
            q: asked.query,
            gl: asked.country,
            hl: asked.language,
            ll: asked.ll,
          },
        }),
        output: ({ response }) => ({ places: at(response.body, "places") }),
      },
      // A POST that only reads.
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: {
            q: { type: "string", minLength: 1 },
            ll: {
              type: "string",
              pattern: "^@-?[0-9.]+,-?[0-9.]+,[0-9.]+[zm]$",
            },
            gl: { type: "string", minLength: 1 },
            hl: { type: "string", minLength: 1 },
            page: { type: "integer", minimum: 1 },
          },
          required: ["q"],
        },
      }),
      // A miss is an empty list under a 200, and Serper took its three credits for it.
      noResult: { when: emptyList("places"), billed: true },
      usage: metered(3),
      cost: COST,
      // The next page is the next `page`, for as long as a page has places.
      pagination: pages("places"),
      output: {
        type: "object",
        properties: {
          places: {
            type: "array",
            items: {
              type: "object",
              properties: {
                position: { type: "integer" },
                title: { type: "string" },
                address: { type: "string" },
                rating: { type: "number" },
              },
              required: ["title"],
            },
          },
        },
        required: ["places"],
      },
      request: {
        method: "POST",
        path: "/maps",
      },
    },
    vertical({
      name: "images",
      summary: "Google Images results for a query, as JSON.",
      description:
        "Searches Google Images and returns the images it finds: title, the address of the image and of its thumbnail with their sizes, the source and the page it is on. Give `gl` and `hl` for the country and the language, and `location` for a place. The `next_page` of the answer is the request for the next `page`.",
      field: "images",
      credits: 1,
      capability: {
        name: "images.search",
        input: (asked) => ({ body: { q: asked.query } }),
        output: ({ response }) => ({
          results: entries(
            at(response.body, "images"),
            (item) => ({
              image_url: textOf(at(item, "imageUrl")),
              page_url: textOf(at(item, "link")),
              title: textOf(at(item, "title")),
              width: wholeOf(at(item, "imageWidth")),
              height: wholeOf(at(item, "imageHeight")),
              thumbnail_url: textOf(at(item, "thumbnailUrl")),
            }),
            ["image_url"],
          ),
        }),
      },
      examples: [
        { body: { q: "golden retriever puppy" } },
        { body: { q: "golden retriever puppy", gl: "us", hl: "en", page: 2 } },
      ],
    }),
    vertical({
      name: "videos",
      summary: "Google Videos results for a query, as JSON.",
      description:
        "Searches Google Videos and returns the videos it finds: title, link, a snippet, the thumbnail, the duration, the channel and the date. Give `gl` and `hl` for the country and the language, and `location` for a place. The `next_page` of the answer is the request for the next `page`.",
      field: "videos",
      credits: 1,
      examples: [
        { body: { q: "how to make sourdough bread" } },
        { body: { q: "how to make sourdough bread", gl: "gb", hl: "en" } },
      ],
    }),
    vertical({
      name: "news",
      summary: "Google News results for a query, as JSON.",
      description:
        "Searches Google News and returns the articles it finds: title, link, a snippet, the source, the date and the image. `tbs` bounds the time (`qdr:h` for the last hour, `qdr:d` the day, `qdr:w` the week, `qdr:m` the month). Give `gl` and `hl` for the country and the language, and `location` for a place. The `next_page` of the answer is the request for the next `page`.",
      field: "news",
      credits: 1,
      properties: {
        tbs: { type: "string", minLength: 1 },
        num: { type: "integer", minimum: 1 },
      },
      capability: {
        name: "news.search",
        input: (asked) => ({
          body: {
            q: asked.query,
            ...(asked.limit === undefined ? {} : { num: asked.limit }),
          },
        }),
        output: ({ response }) => ({
          results: entries(
            at(response.body, "news"),
            (item) => ({
              url: textOf(at(item, "link")),
              title: textOf(at(item, "title")),
              source: textOf(at(item, "source")),
              published_at: isoOf(at(item, "date")),
              snippet: textOf(at(item, "snippet")),
            }),
            ["url", "title"],
          ),
        }),
      },
      examples: [
        { body: { q: "federal reserve interest rates" } },
        {
          body: { q: "federal reserve interest rates", tbs: "qdr:d", gl: "us" },
        },
      ],
    }),
    vertical({
      name: "places",
      summary: "Google Places for a query, as JSON.",
      description:
        "Searches Google for places and returns what it finds: name, address, rating, coordinates, category, phone and website. Give `location` to search around a named place, `gl` and `hl` for the country and the language, and `ll` (`@` then latitude, longitude and a zoom, such as `@40.7455096,-74.0083012,14z`) to search around a point. The `next_page` of the answer is the request for the next `page`. For the places of a map view and the identifiers that `reviews` takes, `maps` is the one that was recorded.",
      field: "places",
      // One credit, where `maps`, which answers alike, took three.
      credits: 1,
      properties: {
        ll: { type: "string", pattern: "^@-?[0-9.]+,-?[0-9.]+,[0-9.]+[zm]$" },
      },
      examples: [
        { body: { q: "pizza", location: "Chicago, Illinois, United States" } },
        { body: { q: "pizza", ll: "@41.8781,-87.6298,14z" } },
      ],
    }),
    vertical({
      name: "shopping",
      summary: "Google Shopping products for a query, as JSON.",
      description:
        "Searches Google Shopping and returns the products it finds: title, source (the shop), price, rating and number of ratings, the delivery, the image and the `productId`. Give `gl` and `hl` for the country and the language, and `location` for a place. The `next_page` of the answer is the request for the next `page`.",
      notes: ["A search takes two Serper credits, as Serper's document says."],
      field: "shopping",
      credits: 2,
      capability: {
        name: "products.search",
        input: (asked) => ({ body: { q: asked.query } }),
        output: ({ response }) => ({
          results: entries(
            at(response.body, "shopping"),
            (item) => {
              const rawPrice = textOf(at(item, "price"));
              const price =
                rawPrice === undefined
                  ? undefined
                  : num(rawPrice.replace(/[^0-9.]/g, ""));
              return {
                title: textOf(at(item, "title")),
                url: textOf(at(item, "link")),
                merchant: textOf(at(item, "source")),
                price,
                image_url: textOf(at(item, "imageUrl")),
              };
            },
            ["title", "url"],
          ),
        }),
      },
      examples: [
        { body: { q: "mechanical keyboard" } },
        { body: { q: "mechanical keyboard", gl: "de", hl: "de" } },
      ],
    }),
    vertical({
      name: "scholar",
      summary: "Google Scholar results for a query, as JSON.",
      description:
        "Searches Google Scholar and returns the papers it finds: title, link, a snippet, the publication information, the year and the number of citations. Give `gl` and `hl` for the country and the language. The `next_page` of the answer is the request for the next `page`.",
      notes: [
        "A search takes one Serper credit, where Serper's document says two.",
      ],
      field: "organic",
      credits: 1,
      capability: {
        name: "papers.search",
        input: (asked) => ({ body: { q: asked.query } }),
        output: ({ response }) => ({
          results: entries(
            at(response.body, "organic"),
            (item) => {
              const info = textOf(at(item, "publicationInfo"));
              const authorsPart = info?.split(" - ")[0];
              const authors =
                authorsPart === undefined
                  ? undefined
                  : authorsPart
                      .split(",")
                      .map((a) => a.replace(/…$/, "").trim())
                      .filter((a) => a !== "");
              return {
                title: textOf(at(item, "title")),
                url: textOf(at(item, "link")),
                authors:
                  authors !== undefined && authors.length > 0
                    ? authors
                    : undefined,
                year: wholeOf(at(item, "year")),
                citations: wholeOf(at(item, "citedBy")),
                snippet: textOf(at(item, "snippet")),
              };
            },
            ["title", "url"],
          ),
        }),
      },
      examples: [
        { body: { q: "attention is all you need" } },
        { body: { q: "retrieval augmented generation", page: 2 } },
      ],
    }),
    vertical({
      name: "patents",
      summary: "Google Patents results for a query, as JSON.",
      description:
        "Searches Google Patents and returns the patents it finds: title, link, a snippet, the inventor, the assignee, the dates and the patent number. Give `gl` and `hl` for the country and the language. The `next_page` of the answer is the request for the next `page`.",
      field: "organic",
      credits: 1,
      examples: [
        { body: { q: "solid state battery electrolyte" } },
        { body: { q: "solid state battery electrolyte", page: 2 } },
      ],
    }),
    {
      name: "autocomplete",
      meta: {
        summary: "The completions that Google suggests for a start of a query.",
        description:
          "Returns the queries that Google's search box suggests as `q` is typed, each as a `value` in `suggestions`. Give `gl` and `hl` for the country and the language.",
        notes: [
          "Serper does not say what a call takes; what its answer says is charged.",
        ],
      },
      examples: [
        { input: { body: { q: "how to learn" } } },
        { input: { body: { q: "how to learn", gl: "us", hl: "en" } } },
      ],
      capability: {
        name: "google.autocomplete.suggest",
        input: (asked) => ({
          body: {
            q: asked.query,
            gl: asked.country,
            hl: asked.language,
          },
        }),
        output: ({ response }) => ({
          suggestions: listOf(at(response.body, "suggestions")).flatMap(
            (item) => {
              const value = textOf(at(item, "value"));
              return value === undefined ? [] : [value];
            },
          ),
        }),
      },
      // A POST that only reads.
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: {
            q: { type: "string", minLength: 1 },
            gl: { type: "string", minLength: 1 },
            hl: { type: "string", minLength: 1 },
          },
          required: ["q"],
        },
      }),
      noResult: { when: emptyList("suggestions"), billed: true },
      usage: metered(1),
      cost: COST,
      request: { method: "POST", path: "/autocomplete" },
    },
    {
      name: "reviews",
      meta: {
        summary: "The Google reviews of a place, as JSON.",
        description:
          "Returns the reviews of the place that `fid`, `cid` or `placeId` names, each with its rating, text, date and author, and the `nextPageToken` for the reviews after them. The identifiers are in the answers of `maps` and `places`. `sortBy` orders them (`mostRelevant`, `newest`, `highestRating` or `lowestRating`); `gl` and `hl` are the country and the language.",
        notes: [
          "One of `fid`, `cid` and `placeId` is needed.",
          "Serper does not say what a call takes; what its answer says is charged.",
        ],
      },
      examples: [
        { input: { body: { cid: "5280283864323421498" } } },
        {
          input: {
            body: {
              placeId: "ChIJN1t_tDeuEmsRUsoyG83frY4",
              sortBy: "newest",
              gl: "us",
            },
          },
        },
      ],
      // A POST that only reads.
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: {
            fid: { type: "string", minLength: 1 },
            cid: { type: "string", minLength: 1 },
            placeId: { type: "string", minLength: 1 },
            sortBy: {
              enum: ["mostRelevant", "newest", "highestRating", "lowestRating"],
            },
            nextPageToken: { type: "string", minLength: 1 },
            gl: { type: "string", minLength: 1 },
            hl: { type: "string", minLength: 1 },
          },
        },
      }),
      usage: metered(1),
      cost: COST,
      pagination: {
        next: ({ input, response }) => {
          const token = at(response.body, "nextPageToken");
          if (typeof token !== "string" || token.length === 0) return null;
          return { body: { ...bodyOf(input), nextPageToken: token } };
        },
      },
      request: { method: "POST", path: "/reviews" },
    },
    {
      name: "lens",
      meta: {
        summary: "What Google Lens finds for the image at an address, as JSON.",
        description:
          "Searches Google Lens with the image at `url`, which must be a public address of a JPG or PNG, and returns the pages that show the same or a like image (`visualMatches`) and the products that match it (`shoppingMatches`). `gl` and `hl` are the country and the language.",
        notes: [
          "Serper does not say what a call takes; what its answer says is charged.",
        ],
      },
      examples: [
        { input: { body: { url: "https://i.imgur.com/HBrB8p0.png" } } },
        {
          input: {
            body: {
              url: "https://i.imgur.com/HBrB8p0.png",
              gl: "us",
              hl: "en",
            },
          },
        },
      ],
      // A POST that only reads.
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: {
            url: { type: "string", minLength: 8 },
            gl: { type: "string", minLength: 1 },
            hl: { type: "string", minLength: 1 },
          },
          required: ["url"],
        },
      }),
      usage: metered(3),
      cost: COST,
      request: { method: "POST", path: "/lens" },
    },
    {
      name: "scrape-page",
      meta: {
        summary: "The text of a web page, and its markdown, links and images.",
        description:
          "Reads the page at `url` and returns its `title` and `text`. `includeMarkdown` adds the page as markdown, which is what a model reads best; `includeLinks`, `includeImages` and `includeVideos` add the page's links, images and embedded videos.",
        notes: [
          "Serper does not say what a call takes; what its answer says is charged.",
        ],
      },
      examples: [
        { input: { body: { url: "https://example.com" } } },
        {
          input: {
            body: {
              url: "https://example.com",
              includeMarkdown: true,
              includeLinks: true,
            },
          },
        },
      ],
      // A POST that only reads.
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: {
            url: { type: "string", minLength: 8 },
            includeMarkdown: { type: "boolean" },
            includeLinks: { type: "boolean" },
            includeImages: { type: "boolean" },
            includeVideos: { type: "boolean" },
          },
          required: ["url"],
        },
      }),
      capability: {
        name: "web.page.read",
        input: (asked) => ({
          body: { url: asked.url, includeMarkdown: true },
        }),
        output: ({ response }) => ({
          content: filled(at(response.body, "markdown"))
            ? at(response.body, "markdown")
            : at(response.body, "text"),
        }),
      },
      noResult: {
        when: ({ response }) =>
          response.status === 200 &&
          !filled(at(response.body, "markdown")) &&
          !filled(at(response.body, "text")),
      },
      usage: metered(2),
      cost: COST,
      request: { baseUrl: SCRAPE, method: "POST", path: "/" },
    },
  ],
};
