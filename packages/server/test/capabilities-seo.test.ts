import type { Json } from "@duang-ai/engine/definition";
import { ahrefs } from "@duang-ai/providers/ahrefs";
import { dataforseo } from "@duang-ai/providers/dataforseo";
import { serpapi } from "@duang-ai/providers/serpapi";
import { serper } from "@duang-ai/providers/serper";
import { expect, test } from "vitest";
import {
  after,
  built,
  given,
  problemsOf,
  providerProblemsOf,
  read,
  recorded,
  shipping,
} from "./support/provider";

shipping(ahrefs, dataforseo, serpapi, serper);

// What the SEO capabilities and the SERP operations give, from answers recorded of the providers
// (providers/*/fixtures), and the refusals a mapping makes before anything is sent.

const INPUT = {
  query: "coffee",
  country: "us",
  language: "en",
  ll: "@40.7455096,-74.0083012,14z",
};

test("the capability gives back the organic results of what Serper answered", () => {
  const input = {
    query: "cloudflare workers",
    country: "de",
    language: "de",
    location: "Berlin, Germany",
  };
  const { answer } = recorded("serper", "search");
  const result = given("google.serp.organic", "serper", input, answer);
  expect(result.kind).toBe("succeeded");
  const links = (answer.body as { organic: { link: string }[] }).organic.map(
    (one) => one.link,
  );
  expect(links.length).toBeGreaterThan(0);
  expect(
    (result.output as { results: { link: string }[] }).results.map(
      (one) => one.link,
    ),
  ).toEqual(links);
});

test("a query Google has no results for is no result, not an empty success", () => {
  expect(
    given(
      "google.serp.organic",
      "serper",
      { query: "zzqqxx" },
      recorded("serper", "search-no-result").answer,
    ).kind,
  ).toBe("no_result");
});

test("SerpApi's local results are the places", async () => {
  const { answer } = recorded("serpapi", "maps-search");
  const result = given("google.serp.maps", "serpapi", INPUT, answer);
  expect(result.kind).toBe("succeeded");
  const titles = (
    answer.body as { local_results: { title: string }[] }
  ).local_results.map((one) => one.title);
  expect(
    (result.output as { places: { title: string }[] }).places.map(
      (one) => one.title,
    ),
  ).toEqual(titles);
});

test("the capability gives back the organic results of what SerpApi answered", () => {
  const input = { query: "coffee", country: "us", language: "en" };
  const { answer } = recorded("serpapi", "search");
  const result = given("google.serp.organic", "serpapi", input, answer);
  expect(result.kind).toBe("succeeded");
  const links = (
    answer.body as { organic_results: { link: string }[] }
  ).organic_results.map((one) => one.link);
  expect(
    (result.output as { results: { link: string }[] }).results.map(
      (one) => one.link,
    ),
  ).toEqual(links);
});

test("the next page of a Maps search is twenty further, and there is one while SerpApi offers it", () => {
  const { input, answer } = recorded("serpapi", "maps-search");
  const next = after("serpapi/maps-search", input, answer);
  expect(next).not.toBeNull();
  expect(built("serpapi/maps-search", { ...input, ...next }).query.start).toBe(
    "20",
  );
  // An answer with no further page offered is the last.
  const { serpapi_pagination: _, ...ended } = recorded(
    "serpapi",
    "maps-search-page-2",
  ).answer.body as Record<string, unknown>;
  expect(
    after("serpapi/maps-search", input, {
      status: 200,
      body: ended as never,
    }),
  ).toBeNull();
});

test("images are paged by number and videos by ten, each ending when its answer does", () => {
  const images = recorded("serpapi", "images-search");
  expect(
    built("serpapi/images-search", {
      ...images.input,
      ...after("serpapi/images-search", images.input, images.answer),
    }).query.ijn,
  ).toBe("1");
  const videos = recorded("serpapi", "videos-search");
  expect(
    built("serpapi/videos-search", {
      ...videos.input,
      ...after("serpapi/videos-search", videos.input, videos.answer),
    }).query.start,
  ).toBe("10");
  expect(
    read(
      "serpapi/videos-search",
      { query: { q: "coffee" } },
      { status: 200, body: { error: "No results.", video_results: [] } },
    ).kind,
  ).toBe("no_result");
});

test("Scholar needs a query or the article to list citations of, and pages by ten", () => {
  for (const input of [{}, { query: { as_ylo: 2020 } }])
    expect(
      problemsOf("serpapi/scholar-search", input).length,
      JSON.stringify(input),
    ).toBeGreaterThan(0);
  expect(
    problemsOf("serpapi/scholar-search", {
      query: { cites: "1275980731835430123" },
    }),
  ).toEqual([]);
  const { input, answer } = recorded("serpapi", "scholar-search");
  expect(
    built("serpapi/scholar-search", {
      ...input,
      ...after("serpapi/scholar-search", input, answer),
    }).query.start,
  ).toBe("10");
});

test("the next page of jobs is the token that SerpApi gave, and not a count", () => {
  const { input, answer } = recorded("serpapi", "jobs-search");
  const token = (
    answer.body as { serpapi_pagination: { next_page_token: string } }
  ).serpapi_pagination.next_page_token;
  expect(
    built("serpapi/jobs-search", {
      ...input,
      ...after("serpapi/jobs-search", input, answer),
    }).query.next_page_token,
  ).toBe(token);
});

test("google.keywords.volume gives each keyword and its volume as whole numbers", () => {
  const input = {
    keywords: ["coffee maker", "espresso machine"],
    country: "us",
    language: "en",
  };
  // Only what every provider has: the keyword and its volume, as whole numbers.
  const result = given(
    "google.keywords.volume",
    "dataforseo",
    input,
    recorded("dataforseo", "search-volume").answer,
  );
  expect(result.kind).toBe("succeeded");
  expect(result.output).toEqual({
    keywords: [
      { keyword: "Sample text 1345", search_volume: 201000 },
      { keyword: expect.any(String), search_volume: expect.any(Number) },
    ],
  });
});

test("keywords Google Ads has no volume for come back without one, and when none has one the call is no result, charged", () => {
  const input = { keywords: ["zxqvbnmkjhgfdsa qwpoeiruty"], country: "us" };
  const none = given(
    "google.keywords.volume",
    "dataforseo",
    input,
    recorded("dataforseo", "search-volume-no-data").answer,
  );
  expect(none.kind).toBe("no_result");
  const partly = given(
    "google.keywords.volume",
    "dataforseo",
    { keywords: ["coffee maker", "kfjdhs"], country: "us" },
    {
      status: 200,
      body: {
        status_code: 20000,
        tasks: [
          {
            status_code: 20000,
            result: [
              { keyword: "coffee maker", search_volume: 201000 },
              { keyword: "kfjdhs", search_volume: null },
            ],
          },
        ],
      },
    },
  );
  expect(partly.output).toEqual({
    keywords: [
      { keyword: "coffee maker", search_volume: 201000 },
      { keyword: "kfjdhs" },
    ],
  });
});

test("a country DataForSEO has no location for is refused before anything is sent, not answered for the world", () => {
  for (const capability of ["google.keywords.volume", "google.keywords.ideas"])
    expect(
      providerProblemsOf(capability, "dataforseo", {
        keywords: ["coffee"],
        country: "zz",
      }).length,
      capability,
    ).toBeGreaterThan(0);
});

test("google.keywords.ideas gives back the ideas as keyword and volume", () => {
  const input = { keywords: ["coffee maker"], country: "us", language: "en" };
  expect(
    given(
      "google.keywords.ideas",
      "dataforseo",
      input,
      recorded("dataforseo", "keyword-ideas").answer,
    ).output,
  ).toMatchObject({
    keywords: [
      { keyword: "Sample text 1368", search_volume: 2740000 },
      { keyword: "Sample text 1372", search_volume: 2240000 },
    ],
  });
});

test("the next page of ideas, asked of the operation, starts after the ideas given", () => {
  const { input, answer } = recorded("dataforseo", "keyword-ideas");
  const [task] = input.body as Record<string, Json>[];
  const withLimit = { body: [{ ...task, limit: 10 }] };
  const next = after("dataforseo/keyword-ideas", withLimit, answer);
  expect(next).not.toBeNull();
  expect(
    built("dataforseo/keyword-ideas", { ...withLimit, ...next }).body,
  ).toMatchObject([{ limit: 10, offset: 10 }]);
});

test("the pages of ideas end where Labs counted, and at ten thousand", () => {
  const page = (offset: number, count: number, total: number) => ({
    status: 200,
    body: {
      status_code: 20000,
      tasks: [
        {
          status_code: 20000,
          result: [
            {
              total_count: total,
              items_count: count,
              offset,
              items: Array.from({ length: count }, (_, at) => ({
                keyword: `k${offset + at}`,
              })),
            },
          ],
        },
      ],
    },
  });
  const input = { body: [{ keywords: ["a"], location_code: 2840, limit: 10 }] };
  for (const [answer, more] of [
    [page(0, 10, 12), true],
    [page(10, 2, 12), false],
    [page(9990, 10, 50000), false],
    [page(9980, 10, 50000), true],
  ] as const)
    expect(
      after("dataforseo/keyword-ideas", input, answer) !== null,
      JSON.stringify(answer.body.tasks[0]?.result[0]).slice(0, 60),
    ).toBe(more);
});

test("seeds Labs has no ideas for are no result, and a location it refuses is a rejection, not a success", () => {
  expect(
    given(
      "google.keywords.ideas",
      "dataforseo",
      { keywords: ["zxqvbnmkjhgfdsa qwpoeiruty"], country: "us" },
      recorded("dataforseo", "keyword-ideas-no-result").answer,
    ).kind,
  ).toBe("no_result");
  // The answer is HTTP 200 and `20000` at the top; the task says it was refused.
  const refused = recorded("dataforseo", "keyword-ideas-invalid-input");
  expect(
    read("dataforseo/keyword-ideas", refused.input, refused.answer).kind,
  ).toBe("provider_rejected");
});

test("Ahrefs does not answer what it cannot honor: a language, or a keyword with a comma", () => {
  expect(
    providerProblemsOf("google.keywords.volume", "ahrefs", {
      keywords: ["kaffeemaschine"],
      country: "de",
      language: "de",
    }),
  ).toEqual(["language counts a country's searches, in any language"]);
  expect(
    providerProblemsOf("google.keywords.ideas", "ahrefs", {
      keywords: ["a, b"],
      country: "us",
    }),
  ).toEqual(["keywords takes its keywords with commas between them"]);
});

test("google.autocomplete.suggest gives what SerpApi recorded, in Google's order", () => {
  const result = given(
    "google.autocomplete.suggest",
    "serpapi",
    { query: "coffee" },
    recorded("serpapi", "autocomplete").answer,
  );
  expect(result.kind).toBe("succeeded");
  expect(result.outputProblems).toEqual([]);
  const { suggestions } = result.output as { suggestions: string[] };
  expect(suggestions.slice(0, 2)).toEqual([
    "Sample text 10665",
    "Sample text 10667",
  ]);
});

test("google.serp.maps gives what Serper recorded: the places, and no result for none", () => {
  const { input, answer } = recorded("serper", "maps");
  const found = given(
    "google.serp.maps",
    "serper",
    { query: String((input.body as { q: string }).q) },
    answer,
  );
  expect(found.kind).toBe("succeeded");
  expect((found.output as { places: unknown[] }).places.length).toBeGreaterThan(
    0,
  );
  expect(
    given(
      "google.serp.maps",
      "serper",
      { query: "zzqqxx" },
      recorded("serper", "maps-no-result").answer,
    ).kind,
  ).toBe("no_result");
});
