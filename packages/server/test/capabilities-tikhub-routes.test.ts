import { tikhub } from "@duang-ai/providers/tikhub";
import { expect, test } from "vitest";
import { given, recorded, shipping } from "./support/provider";

shipping(tikhub);

// Paid TikHub routes wired across 30 global and Chinese social capabilities, verified against
// live-recorded fixtures (`outputProblems === []`).

test("tikhub paid routes satisfy global social capabilities", () => {
  const cases = [
    [
      "instagram.user.profile",
      "instagram-v2-fetch-user-info",
      { username: "nasa" },
    ],
    [
      "instagram.user.posts",
      "instagram-v2-fetch-user-posts",
      { username: "nasa", limit: 3 },
    ],
    [
      "instagram.user.reels",
      "instagram-v2-fetch-user-reels",
      { username: "nasa", limit: 3 },
    ],
    [
      "instagram.post.get",
      "instagram-v1-fetch-post-by-url",
      { url: "https://www.instagram.com/p/sample00001/" },
    ],
    [
      "instagram.hashtag.posts",
      "instagram-v1-fetch-hashtag-posts",
      { hashtag: "coffee", limit: 3 },
    ],
    [
      "tiktok.user.videos",
      "tiktok-app-v3-fetch-user-post-videos",
      { username: "tiktok", limit: 3 },
    ],
    [
      "youtube.videos.search",
      "youtube-web-v2-get-general-search-v2",
      { query: "coffee", limit: 3 },
    ],
    [
      "youtube.channel.videos",
      "youtube-web-v2-get-channel-videos",
      { channel_id: "UCsample0000000000000001", limit: 3 },
    ],
    [
      "youtube.video.get",
      "youtube-web-v2-get-video-info",
      { video_id: "sample00001" },
    ],
    [
      "reddit.posts.search",
      "reddit-app-fetch-dynamic-search",
      { query: "coffee", limit: 3 },
    ],
    [
      "reddit.subreddit.posts",
      "reddit-app-fetch-subreddit-feed",
      { subreddit: "coffee", sort: "hot", limit: 3 },
    ],
    [
      "x.user.profile",
      "twitter-web-fetch-user-profile-ok",
      { username: "nasa" },
    ],
    [
      "x.user.tweets",
      "twitter-web-fetch-user-post-tweet",
      { username: "nasa", limit: 3 },
    ],
    [
      "x.tweets.search",
      "twitter-web-fetch-search-timeline",
      { query: "coffee", limit: 3 },
    ],
    [
      "x.tweet.get",
      "twitter-web-fetch-tweet-detail",
      { tweet_id: "900000000000001" },
    ],
    [
      "x.tweet.replies",
      "twitter-web-fetch-post-comments",
      { tweet_id: "900000000000001", limit: 3 },
    ],
    [
      "linkedin.person.profile",
      "linkedin-web-v2-get-user-profile",
      { url: "https://www.linkedin.com/in/jane-doe-example/" },
    ],
    [
      "linkedin.company.profile",
      "linkedin-web-v2-get-company-profile",
      { url: "https://www.linkedin.com/company/stripe/" },
    ],
    [
      "linkedin.company.posts",
      "linkedin-web-v2-get-company-posts",
      { url: "https://www.linkedin.com/company/stripe/", limit: 3 },
    ],
    [
      "threads.user.profile",
      "threads-web-fetch-user-info",
      { username: "instagram" },
    ],
    [
      "threads.posts.search",
      "threads-web-search-posts",
      { query: "coffee", limit: 3 },
    ],
    [
      "telegram.channel.profile",
      "telegram-web-fetch-channel-info",
      { handle: "telegram" },
    ],
    [
      "telegram.channel.posts",
      "telegram-web-fetch-channel-posts",
      { handle: "telegram", limit: 3 },
    ],
  ] as const;

  for (const [capability, fixture, input] of cases) {
    const res = given(
      capability,
      "tikhub",
      input,
      recorded("tikhub", fixture).answer,
    );
    expect(res.kind, `${capability} (${fixture})`).toBe("succeeded");
    expect(res.outputProblems, `${capability} (${fixture})`).toEqual([]);
  }
});

test("tikhub paid routes satisfy Chinese social capabilities", () => {
  const cases = [
    [
      "douyin.user.videos",
      "douyin-app-v3-fetch-user-post-videos",
      {
        sec_uid: "MS4wLjABAAAAsample8000000000000000000000000000000000000",
        limit: 3,
      },
    ],
    [
      "bilibili.user.videos",
      "bilibili-app-fetch-user-videos",
      { user_id: "90000312", limit: 3 },
    ],
    [
      "xiaohongshu.notes.search",
      "xiaohongshu-app-v2-search-notes",
      { query: "咖啡", limit: 3 },
    ],
    [
      "xiaohongshu.user.profile",
      "xiaohongshu-app-v2-get-user-info",
      { user_id: "sample-id-176" },
    ],
    [
      "xiaohongshu.note.comments",
      "xiaohongshu-app-v2-get-note-comments",
      { note_id: "000000000000000000000001", limit: 3 },
    ],
    [
      "kuaishou.videos.search",
      "kuaishou-app-search-video-v2",
      { query: "咖啡", limit: 3 },
    ],
    [
      "zhihu.user.profile",
      "zhihu-web-fetch-user-info",
      { url_token: "zhihuadmin" },
    ],
  ] as const;

  for (const [capability, fixture, input] of cases) {
    const res = given(
      capability,
      "tikhub",
      input,
      recorded("tikhub", fixture).answer,
    );
    expect(res.kind, `${capability} (${fixture})`).toBe("succeeded");
    expect(res.outputProblems, `${capability} (${fixture})`).toEqual([]);
  }
});
