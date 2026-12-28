import { at, type Json } from "@duang-ai/engine/definition";
import { contextDev } from "@duang-ai/providers/context-dev";
import { exa } from "@duang-ai/providers/exa";
import { firecrawl } from "@duang-ai/providers/firecrawl";
import { hackerNews } from "@duang-ai/providers/hacker-news";
import { jinaReader } from "@duang-ai/providers/jina-reader";
import { keenable } from "@duang-ai/providers/keenable";
import { octen } from "@duang-ai/providers/octen";
import { openalex } from "@duang-ai/providers/openalex";
import { parallel } from "@duang-ai/providers/parallel";
import { scrapecreators } from "@duang-ai/providers/scrapecreators";
import { search1api } from "@duang-ai/providers/search1api";
import { serpapi } from "@duang-ai/providers/serpapi";
import { serper } from "@duang-ai/providers/serper";
import { tavily } from "@duang-ai/providers/tavily";
import { tinyfish } from "@duang-ai/providers/tinyfish";
import { expect, test } from "vitest";
import {
  after,
  given,
  providerProblemsOf,
  recorded,
  shipping,
} from "./support/provider";

shipping(
  contextDev,
  exa,
  firecrawl,
  hackerNews,
  jinaReader,
  keenable,
  octen,
  openalex,
  parallel,
  scrapecreators,
  search1api,
  serpapi,
  serper,
  tavily,
  tinyfish,
);

// What the web capabilities give, from answers recorded of the providers (providers/*/fixtures). An
// answer written from a provider's documentation is not a test input: it would restate the mapping.

test("news.search gives what SerpApi recorded, as articles with a publisher and a time", () => {
  const { input, answer } = recorded("serpapi", "news-search");
  const result = given(
    "news.search",
    "serpapi",
    { query: String((input.query as { q: string }).q) },
    answer,
  );
  expect(result.kind).toBe("succeeded");
  expect(result.outputProblems).toEqual([]);
  const { results } = result.output as {
    results: {
      url: string;
      title: string;
      source?: string;
      published_at?: string;
    }[];
  };
  expect(results).toHaveLength(3);
  expect(results[0]).toMatchObject({
    source: "Sample text 11507",
    published_at: "2026-11-08T12:00:00.000Z",
  });
  expect(results.every((one) => one.url.startsWith("https://"))).toBe(true);
});

test("images.search gives what SerpApi recorded, with the image's own address and not its thumbnail's", () => {
  const result = given(
    "images.search",
    "serpapi",
    { query: "coffee", limit: 3 },
    recorded("serpapi", "images-search").answer,
  );
  expect(result.kind).toBe("succeeded");
  expect(result.outputProblems).toEqual([]);
  const { results } = result.output as {
    results: { image_url: string; thumbnail_url?: string; width?: number }[];
  };
  expect(results).toHaveLength(3);
  expect(results[0]?.image_url).toMatch(/^https:\/\//);
  expect(results[0]?.image_url).not.toBe(results[0]?.thumbnail_url);
  expect(typeof results[0]?.width).toBe("number");
});

test("products.search gives what SerpApi recorded: the price as a number, and no currency it does not say", () => {
  const result = given(
    "products.search",
    "serpapi",
    { query: "coffee", limit: 5 },
    recorded("serpapi", "shopping-search").answer,
  );
  expect(result.kind).toBe("succeeded");
  expect(result.outputProblems).toEqual([]);
  const { results } = result.output as {
    results: {
      title: string;
      url: string;
      merchant?: string;
      price?: number;
      currency?: string;
    }[];
  };
  expect(results.length).toBeGreaterThan(0);
  expect(results.length).toBeLessThanOrEqual(5);
  expect(typeof results[0]?.price).toBe("number");
  expect(results[0]).not.toHaveProperty("currency");
  expect(results[0]?.title).toBe("Sample text 11731");
});

test("papers.search gives what OpenAlex recorded: the DOI as the address, the authors, the year and the citations", () => {
  const result = given(
    "papers.search",
    "openalex",
    { query: "attention is all you need", limit: 3 },
    recorded("openalex", "search-works").answer,
  );
  expect(result.kind).toBe("succeeded");
  expect(result.outputProblems).toEqual([]);
  const { results } = result.output as {
    results: {
      title: string;
      url: string;
      authors: string[];
      year: number;
      citations: number;
    }[];
  };
  expect(results).toHaveLength(3);
  expect(results[0]).toMatchObject({
    title: "Sample text 6298",
    url: "https://doi.org/sample6296/sample0000006297",
    year: 2017,
    citations: 136165,
  });
  expect(results[0]?.authors[0]).toBe("Sample text 6299");
});

test("papers.search gives what SerpApi recorded, with the authors Google lists and the citations", () => {
  const result = given(
    "papers.search",
    "serpapi",
    { query: "coffee" },
    recorded("serpapi", "scholar-search").answer,
  );
  expect(result.kind).toBe("succeeded");
  expect(result.outputProblems).toEqual([]);
  const { results } = result.output as {
    results: { title: string; authors: string[]; citations?: number }[];
  };
  expect(results[0]).toMatchObject({
    title: "Sample text 11597",
    authors: ["Sample text 11601"],
    citations: 404,
  });
});

test("papers.search is no result when OpenAlex finds no work", () => {
  expect(
    given(
      "papers.search",
      "openalex",
      { query: "zzzxqj" },
      recorded("openalex", "search-works-no-result").answer,
    ).kind,
  ).toBe("no_result");
});

test("a search offers the next page", () => {
  // The recording has more pages than it was asked for, so there is a next.
  const { input, answer } = recorded("hacker-news", "search");
  expect(after("hacker-news/search", input, answer)).not.toBeNull();
});

test("web.page.read gives what Tavily recorded as text, and is no result for a page it could not read", () => {
  const read = given(
    "web.page.read",
    "tavily",
    { url: "https://a.example" },
    recorded("tavily", "extract").answer,
  );
  expect(read.kind).toBe("succeeded");
  expect(typeof (read.output as { content?: string }).content).toBe("string");
  expect(
    given(
      "web.page.read",
      "tavily",
      { url: "https://nothing.example" },
      recorded("tavily", "extract-failed").answer,
    ).kind,
  ).toBe("no_result");
});

test("Serper serves news, images, products, papers and Google autocomplete from recorded fixtures", () => {
  const news = given(
    "news.search",
    "serper",
    { query: "federal reserve interest rates", limit: 3 },
    recorded("serper", "news").answer,
  );
  expect(news.kind).toBe("succeeded");
  expect(news.outputProblems).toEqual([]);
  expect(
    (news.output as { results: unknown[] }).results.length,
  ).toBeGreaterThan(0);

  const images = given(
    "images.search",
    "serper",
    { query: "golden retriever puppy", limit: 3 },
    recorded("serper", "images").answer,
  );
  expect(images.kind).toBe("succeeded");
  expect(images.outputProblems).toEqual([]);
  expect(
    (images.output as { results: unknown[] }).results.length,
  ).toBeGreaterThan(0);

  const products = given(
    "products.search",
    "serper",
    { query: "mechanical keyboard", limit: 3 },
    recorded("serper", "shopping").answer,
  );
  expect(products.kind).toBe("succeeded");
  expect(products.outputProblems).toEqual([]);
  expect(
    (products.output as { results: { price?: number }[] }).results[0]?.price,
  ).toBe(119.99);

  const papers = given(
    "papers.search",
    "serper",
    { query: "attention is all you need", limit: 3 },
    recorded("serper", "scholar").answer,
  );
  expect(papers.kind).toBe("succeeded");
  expect(papers.outputProblems).toEqual([]);
  expect(
    (papers.output as { results: { year?: number; citations?: number }[] })
      .results[0],
  ).toMatchObject({ year: 2017, citations: 282662 });

  const auto = given(
    "google.autocomplete.suggest",
    "serper",
    { query: "how to learn" },
    recorded("serper", "autocomplete").answer,
  );
  expect(auto.kind).toBe("succeeded");
  expect(auto.outputProblems).toEqual([]);
  expect(
    (auto.output as { suggestions: string[] }).suggestions.length,
  ).toBeGreaterThan(0);
});

test("Scrape Creators serves X profile, user tweets and post search from recorded fixtures", () => {
  const profile = given(
    "x.user.profile",
    "scrapecreators",
    { username: "@NASA" },
    recorded("scrapecreators", "twitter-profile").answer,
  );
  expect(profile.kind).toBe("succeeded");
  expect(profile.outputProblems).toEqual([]);
  expect(profile.output).toMatchObject({
    username: "sample8299",
    name: "NASA",
    verified: true,
  });

  const userTweets = given(
    "x.user.tweets",
    "scrapecreators",
    { username: "NASA", limit: 2 },
    recorded("scrapecreators", "twitter-user-tweets").answer,
  );
  expect(userTweets.kind).toBe("succeeded");
  expect(userTweets.outputProblems).toEqual([]);
  // `limit` is how many the provider is asked for; the tweets it gave are all given.
  expect(userTweets.output).toEqual(
    given(
      "x.user.tweets",
      "scrapecreators",
      { username: "NASA" },
      recorded("scrapecreators", "twitter-user-tweets").answer,
    ).output,
  );

  const searchTweets = given(
    "x.tweets.search",
    "scrapecreators",
    { query: "nasa", limit: 2 },
    recorded("scrapecreators", "twitter-search-posts").answer,
  );
  expect(searchTweets.kind).toBe("succeeded");
  expect(searchTweets.outputProblems).toEqual([]);
  expect(
    (searchTweets.output as { tweets: { author?: string }[] }).tweets[0]
      ?.author,
  ).toBe("sample8299");

  expect(
    providerProblemsOf("x.tweets.search", "scrapecreators", {
      query: "nasa",
      sort: "latest",
    }),
  ).not.toEqual([]);
});

// A passage of each page is what lets a caller choose a result without paying to read it. Each
// provider names it its own way, and the capability gives it as `snippet`; one that gives none,
// as Exa's search without `contents`, leaves it out.
test("web.search gives each provider's passage of a page as its snippet", () => {
  const cases = [
    ["search1api", "search", "results", "snippet"],
    ["context-dev", "search-web", "results", "description"],
    ["keenable", "search", "results", "snippet"],
    ["firecrawl", "search", "data.web", "description"],
    ["tavily", "search", "results", "content"],
    ["tinyfish", "search-web", "results", "snippet"],
    ["octen", "search", "data.results", "highlight"],
    ["parallel", "search-web-fast", "results", "excerpts"],
    ["jina-reader", "search", "data", "description"],
  ] as const;
  for (const [provider, fixture, list, field] of cases) {
    const { answer } = recorded(provider, fixture);
    const result = given("web.search", provider, { query: "q" }, answer);
    expect(result.kind, provider).toBe("succeeded");
    expect(result.outputProblems, provider).toEqual([]);
    const first = (
      at(answer.body as Json, ...list.split(".")) as Json[] | undefined
    )?.[0];
    const told = at(first, field);
    const { results } = result.output as { results: { snippet?: string }[] };
    expect(results[0]?.snippet, provider).toBe(
      Array.isArray(told) ? told[0] : told,
    );
  }
  const none = given(
    "web.search",
    "exa",
    { query: "q" },
    recorded("exa", "search").answer,
  );
  expect(none.outputProblems).toEqual([]);
  expect(
    (none.output as { results: object[] }).results.every(
      (one) => !("snippet" in one),
    ),
  ).toBe(true);
});
