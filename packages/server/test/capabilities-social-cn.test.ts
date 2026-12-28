import { justoneapi } from "@duang-ai/providers/justoneapi";
import { tikhub } from "@duang-ai/providers/tikhub";
import { expect, test } from "vitest";
import { given, recorded, shipping } from "./support/provider";

shipping(justoneapi, tikhub);

// Chinese social ecosystem capabilities across Xiaohongshu, Douyin, Bilibili, Weibo, Zhihu,
// Kuaishou, and WeChat Official Accounts verified against live-recorded provider fixtures.

test("xiaohongshu full-lifecycle capabilities satisfy contracts", () => {
  const user = given(
    "xiaohongshu.user.profile",
    "justoneapi",
    { user_id: "sample0005407" },
    recorded("justoneapi", "xiaohongshu-get-user-v3").answer,
  );
  expect(user.kind).toBe("succeeded");
  expect(user.outputProblems).toEqual([]);
  expect(user.output).toMatchObject({
    id: "sample0005407",
    name: "Sample text 5443",
  });

  const userNotes = given(
    "xiaohongshu.user.notes",
    "justoneapi",
    { user_id: "sample0005407", limit: 3 },
    recorded("justoneapi", "xiaohongshu-get-user-note-list-v4").answer,
  );
  expect(userNotes.kind).toBe("succeeded");
  expect(userNotes.outputProblems).toEqual([]);
  expect((userNotes.output as { notes: { id: string }[] }).notes[0]?.id).toBe(
    "sample000000000000005390",
  );

  const noteDetail = given(
    "xiaohongshu.note.get",
    "justoneapi",
    { note_id: "sample000000000000005390" },
    recorded("justoneapi", "xiaohongshu-get-note-detail-v1").answer,
  );
  expect(noteDetail.kind).toBe("succeeded");
  expect(noteDetail.outputProblems).toEqual([]);
  expect(noteDetail.output).toMatchObject({
    id: "sample000000000000005390",
    author: "Sample text 5443",
  });

  const comments = given(
    "xiaohongshu.note.comments",
    "justoneapi",
    { note_id: "sample000000000000005390", limit: 3 },
    recorded("justoneapi", "xiaohongshu-get-note-comment-v2").answer,
  );
  expect(comments.kind).toBe("succeeded");
  expect(comments.outputProblems).toEqual([]);
  expect(
    (comments.output as { comments: { id: string }[] }).comments[0]?.id,
  ).toBe("sample000000000000005388");

  const searchUsers = given(
    "xiaohongshu.users.search",
    "justoneapi",
    { query: "咖啡", limit: 3 },
    recorded("justoneapi", "xiaohongshu-search-user-v2").answer,
  );
  expect(searchUsers.kind).toBe("succeeded");
  expect(searchUsers.outputProblems).toEqual([]);
  expect(
    (searchUsers.output as { users: { id: string }[] }).users.length,
  ).toBeGreaterThan(0);
});

test("douyin and bilibili multi-provider capabilities satisfy contracts", () => {
  for (const [provider, fixture] of [
    ["tikhub", "douyin-app-v3-handler-user-profile"],
    ["justoneapi", "douyin-get-user-detail-v3"],
  ] as const) {
    const profile = given(
      "douyin.user.profile",
      provider,
      { sec_uid: "MS4wsample000000000000000000000000000000000000000002819" },
      recorded(provider, fixture).answer,
    );
    expect(profile.kind, provider).toBe("succeeded");
    expect(profile.outputProblems, provider).toEqual([]);
    expect(profile.output, provider).toMatchObject({
      name: "Sample text 2806",
    });
  }

  const dyVideos = given(
    "douyin.user.videos",
    "justoneapi",
    {
      sec_uid: "MS4wsample000000000000000000000000000000000000000002819",
      limit: 3,
    },
    recorded("justoneapi", "douyin-get-user-video-list-v1").answer,
  );
  expect(dyVideos.kind).toBe("succeeded");
  expect(dyVideos.outputProblems).toEqual([]);
  expect((dyVideos.output as { videos: { id: string }[] }).videos[0]?.id).toBe(
    "900000000002839",
  );

  for (const [provider, fixture] of [
    ["tikhub", "douyin-app-v3-fetch-video-comments"],
    ["justoneapi", "douyin-get-video-comment-v1"],
  ] as const) {
    const comments = given(
      "douyin.video.comments",
      provider,
      { video_id: "900000000003212", limit: 3 },
      recorded(provider, fixture).answer,
    );
    expect(comments.kind, provider).toBe("succeeded");
    expect(comments.outputProblems, provider).toEqual([]);
    expect(
      (comments.output as { comments: { id: string }[] }).comments[0]?.id,
      provider,
    ).toBe("900000000003210");
  }

  const biliJoa = given(
    "bilibili.video.get",
    "justoneapi",
    { bvid: "BVsample2566" },
    recorded("justoneapi", "bilibili-get-video-detail-v2").answer,
  );
  expect(biliJoa.kind).toBe("succeeded");
  expect(biliJoa.outputProblems).toEqual([]);
  expect(biliJoa.output).toMatchObject({
    bvid: "BVsample2566",
    author: "Sample text 2448",
  });

  const biliSearch = given(
    "bilibili.videos.search",
    "justoneapi",
    { query: "咖啡", limit: 3 },
    recorded("justoneapi", "bilibili-search-video-v2").answer,
  );
  expect(biliSearch.kind).toBe("succeeded");
  expect(biliSearch.outputProblems).toEqual([]);
  expect(
    (biliSearch.output as { videos: { bvid: string }[] }).videos[0]?.bvid,
  ).toBe("BVsample2735");

  const biliUserVideos = given(
    "bilibili.user.videos",
    "justoneapi",
    { user_id: "90000312", limit: 3 },
    recorded("justoneapi", "bilibili-get-user-video-list-v2").answer,
  );
  expect(biliUserVideos.kind).toBe("succeeded");
  expect(biliUserVideos.outputProblems).toEqual([]);
  expect(
    (biliUserVideos.output as { videos: { bvid: string }[] }).videos[0]?.bvid,
  ).toBe("BVsample2449");

  const biliComments = given(
    "bilibili.video.comments",
    "justoneapi",
    { aid: "9000000001", limit: 3 },
    recorded("justoneapi", "bilibili-get-video-comment-v2").answer,
  );
  expect(biliComments.kind).toBe("succeeded");
  expect(biliComments.outputProblems).toEqual([]);
  expect(
    (biliComments.output as { comments: { id: string }[] }).comments[0]?.id,
  ).toBe("317341526353");
});

test("weibo, zhihu, kuaishou, and wechat capabilities satisfy contracts", () => {
  const wbSearch = given(
    "weibo.posts.search",
    "tikhub",
    { query: "咖啡", limit: 3 },
    recorded("tikhub", "weibo-app-fetch-search-all").answer,
  );
  expect(wbSearch.kind).toBe("succeeded");
  expect(wbSearch.outputProblems).toEqual([]);
  expect((wbSearch.output as { posts: { id: string }[] }).posts[0]?.id).toBe(
    "900000000015356",
  );

  const zhHot = given(
    "zhihu.trending.list",
    "tikhub",
    { limit: 5 },
    recorded("tikhub", "zhihu-web-fetch-hot-list").answer,
  );
  expect(zhHot.kind).toBe("succeeded");
  expect(zhHot.outputProblems).toEqual([]);
  expect(
    (zhHot.output as { topics: { rank: number; title: string }[] }).topics[0]
      ?.rank,
  ).toBe(1);

  const zhSearch = given(
    "zhihu.content.search",
    "justoneapi",
    { query: "人工智能", limit: 3 },
    recorded("justoneapi", "zhihu-search-v1").answer,
  );
  expect(zhSearch.kind).toBe("succeeded");
  expect(zhSearch.outputProblems).toEqual([]);
  expect(
    (zhSearch.output as { results: { id: string }[] }).results[0]?.id,
  ).toBe("900000000005953");

  const zhUser = given(
    "zhihu.user.profile",
    "justoneapi",
    { url_token: "sample5793" },
    recorded("justoneapi", "zhihu-get-user-info-v1").answer,
  );
  expect(zhUser.kind).toBe("succeeded");
  expect(zhUser.outputProblems).toEqual([]);
  expect(zhUser.output).toMatchObject({
    url_token: "Sample text 5789",
    name: "Sample text 5790",
  });

  const ksSearch = given(
    "kuaishou.videos.search",
    "justoneapi",
    { query: "咖啡", limit: 3 },
    recorded("justoneapi", "kuaishou-search-video-v2").answer,
  );
  expect(ksSearch.kind).toBe("succeeded");
  expect(ksSearch.outputProblems).toEqual([]);
  expect(
    (ksSearch.output as { videos: { author?: string }[] }).videos[0]?.author,
  ).toBe("sample4262");

  const wxAccount = given(
    "wechat.account.get",
    "justoneapi",
    { name: "微信派" },
    recorded("justoneapi", "weixin-get-account-basic-info-v1").answer,
  );
  expect(wxAccount.kind).toBe("succeeded");
  expect(wxAccount.outputProblems).toEqual([]);
  expect(wxAccount.output).toMatchObject({
    name: "Sample text 5288",
    wxid: "Sample text 5290",
  });
});
