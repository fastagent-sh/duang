import { justoneapi } from "@duang-ai/providers/justoneapi";
import { scrapecreators } from "@duang-ai/providers/scrapecreators";
import { expect, test } from "vitest";
import { given, recorded, shipping } from "./support/provider";

shipping(justoneapi, scrapecreators);

// Business social (LinkedIn, Facebook) and emerging social platforms (Threads, Pinterest, Bluesky,
// Telegram) verified against live-recorded provider fixtures.

test("linkedin capabilities satisfy contracts across Scrape Creators and Just One API", () => {
  for (const [provider, fixture] of [
    ["scrapecreators", "linkedin-company"],
    ["justoneapi", "linkedin-get-company-detail-v1"],
  ] as const) {
    const company = given(
      "linkedin.company.profile",
      provider,
      { url: "https://www.linkedin.com/company/sample811/" },
      recorded(provider, fixture).answer,
    );
    expect(company.kind, provider).toBe("succeeded");
    expect(company.outputProblems, provider).toEqual([]);
    expect(company.output, provider).toMatchObject({ name: "Stripe" });
  }

  const personJoa = given(
    "linkedin.person.profile",
    "justoneapi",
    { url: "https://www.linkedin.com/in/sample004386/" },
    recorded("justoneapi", "linkedin-get-user-detail-v1").answer,
  );
  expect(personJoa.kind).toBe("succeeded");
  expect(personJoa.outputProblems).toEqual([]);
  expect(personJoa.output).toMatchObject({
    name: "Sample text 4387",
    company: "Microsoft",
  });

  const compPosts = given(
    "linkedin.company.posts",
    "scrapecreators",
    { url: "https://www.linkedin.com/company/sample811/", limit: 3 },
    recorded("scrapecreators", "linkedin-company-posts").answer,
  );
  expect(compPosts.kind).toBe("succeeded");
  expect(compPosts.outputProblems).toEqual([]);
  expect(
    (compPosts.output as { posts: { id: string }[] }).posts.length,
  ).toBeGreaterThan(0);

  const searchPosts = given(
    "linkedin.posts.search",
    "scrapecreators",
    { query: "AI agents", limit: 3 },
    recorded("scrapecreators", "linkedin-search-posts").answer,
  );
  expect(searchPosts.kind).toBe("succeeded");
  expect(searchPosts.outputProblems).toEqual([]);
  expect(
    (searchPosts.output as { posts: { author?: string }[] }).posts[0]?.author,
  ).toBe("Sample text 8700");

  const liAds = given(
    "ads.linkedin.search",
    "scrapecreators",
    { company: "Stripe", limit: 3 },
    recorded("scrapecreators", "linkedin-ads-search").answer,
  );
  expect(liAds.kind).toBe("succeeded");
  expect(liAds.outputProblems).toEqual([]);
  expect(
    (liAds.output as { ads: { advertiser?: string }[] }).ads[0]?.advertiser,
  ).toBe("Sample text 790");
});

test("facebook, threads, pinterest, bluesky, and telegram capabilities satisfy contracts", () => {
  const fbProfile = given(
    "facebook.page.profile",
    "scrapecreators",
    { url: "https://www.facebook.com/sample8299" },
    recorded("scrapecreators", "facebook-profile").answer,
  );
  expect(fbProfile.kind).toBe("succeeded");
  expect(fbProfile.outputProblems).toEqual([]);
  expect(fbProfile.output).toMatchObject({ id: "900000000008288" });

  const fbPosts = given(
    "facebook.page.posts",
    "scrapecreators",
    { url: "https://www.facebook.com/sample8299", limit: 3 },
    recorded("scrapecreators", "facebook-profile-posts").answer,
  );
  expect(fbPosts.kind).toBe("succeeded");
  expect(fbPosts.outputProblems).toEqual([]);
  expect((fbPosts.output as { posts: { id: string }[] }).posts[0]?.id).toBe(
    "900000000008284",
  );

  const fbSearch = given(
    "facebook.posts.search",
    "justoneapi",
    { query: "sample1570", limit: 3 },
    recorded("justoneapi", "facebook-search-post-v1").answer,
  );
  expect(fbSearch.kind).toBe("succeeded");
  expect(fbSearch.outputProblems).toEqual([]);
  expect((fbSearch.output as { posts: { id: string }[] }).posts[0]?.id).toBe(
    "900000000004031",
  );

  const thProfile = given(
    "threads.user.profile",
    "scrapecreators",
    { username: "janedoe" },
    recorded("scrapecreators", "threads-profile").answer,
  );
  expect(thProfile.kind).toBe("succeeded");
  expect(thProfile.outputProblems).toEqual([]);
  expect(thProfile.output).toMatchObject({ username: "sample9141" });

  const thPosts = given(
    "threads.user.posts",
    "scrapecreators",
    { username: "sample9141", limit: 3 },
    recorded("scrapecreators", "threads-user-posts").answer,
  );
  expect(thPosts.kind).toBe("succeeded");
  expect(thPosts.outputProblems).toEqual([]);
  expect(
    (thPosts.output as { posts: { author?: string }[] }).posts[0]?.author,
  ).toBe("sample9141");

  const thSearch = given(
    "threads.posts.search",
    "scrapecreators",
    { query: "sample1570", limit: 3 },
    recorded("scrapecreators", "threads-search").answer,
  );
  expect(thSearch.kind).toBe("succeeded");
  expect(thSearch.outputProblems).toEqual([]);
  expect(
    (thSearch.output as { posts: { id: string }[] }).posts.length,
  ).toBeGreaterThan(0);

  const pins = given(
    "pinterest.pins.search",
    "scrapecreators",
    { query: "minimalist desk", limit: 3 },
    recorded("scrapecreators", "pinterest-search").answer,
  );
  expect(pins.kind).toBe("succeeded");
  expect(pins.outputProblems).toEqual([]);
  expect((pins.output as { pins: { id: string }[] }).pins[0]?.id).toBe(
    "900000000008749",
  );

  const bskyProfile = given(
    "bluesky.user.profile",
    "scrapecreators",
    { handle: "sample8181" },
    recorded("scrapecreators", "bluesky-profile").answer,
  );
  expect(bskyProfile.kind).toBe("succeeded");
  expect(bskyProfile.outputProblems).toEqual([]);
  expect(bskyProfile.output).toMatchObject({
    handle: "sample8181",
    name: "Sample text 8182",
  });

  const bskyPosts = given(
    "bluesky.user.posts",
    "scrapecreators",
    { handle: "sample8181", limit: 3 },
    recorded("scrapecreators", "bluesky-user-posts").answer,
  );
  expect(bskyPosts.kind).toBe("succeeded");
  expect(bskyPosts.outputProblems).toEqual([]);
  expect(
    (bskyPosts.output as { posts: { author?: string }[] }).posts[0]?.author,
  ).toBe("sample8181");

  const tgChannel = given(
    "telegram.channel.profile",
    "scrapecreators",
    { handle: "telegram" },
    recorded("scrapecreators", "telegram-channel").answer,
  );
  expect(tgChannel.kind).toBe("succeeded");
  expect(tgChannel.outputProblems).toEqual([]);
  expect(tgChannel.output).toMatchObject({
    handle: "sample9122",
    name: "Sample text 9123",
  });

  const tgPosts = given(
    "telegram.channel.posts",
    "scrapecreators",
    { handle: "sample9122", limit: 3 },
    recorded("scrapecreators", "telegram-channel-posts").answer,
  );
  expect(tgPosts.kind).toBe("succeeded");
  expect(tgPosts.outputProblems).toEqual([]);
  expect((tgPosts.output as { posts: { id: string }[] }).posts[0]?.id).toBe(
    "90009126",
  );
});
