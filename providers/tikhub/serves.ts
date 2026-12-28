import { at, Declined, filled, type Json } from "@duang-ai/engine/definition";
import {
  entries,
  isoOf,
  listOf,
  num,
  type Serves,
  textOf,
  wholeOf,
} from "../serve";

// What TikHub's verified public endpoints give to social capabilities, checked against recorded
// responses (`tiktok-web-fetch-user-profile.json`, `douyin-web-fetch-one-video.json`,
// `bilibili-web-fetch-one-video.json`, `weibo-app-fetch-hot-search.json`).

const handleOf = (username: Json | undefined): string =>
  String(username).replace(/^@/, "");

const unixSecondsIso = (value: Json | undefined): string | undefined =>
  typeof value === "number" && Number.isFinite(value)
    ? isoOf(value * 1000)
    : isoOf(value);

function compactCount(value: Json | undefined): number | undefined {
  const direct = wholeOf(value);
  if (direct !== undefined) return direct;
  if (typeof value !== "string") return undefined;
  const cleaned = value.trim().replace(/,/g, "");
  const suffix = cleaned.match(/^([0-9]+(?:\.[0-9]+)?)\s*([KMB])/i);
  if (suffix) {
    const base = Number(suffix[1]);
    const mult =
      suffix[2]?.toUpperCase() === "B"
        ? 1_000_000_000
        : suffix[2]?.toUpperCase() === "M"
          ? 1_000_000
          : 1_000;
    return Number.isFinite(base) ? Math.round(base * mult) : undefined;
  }
  const lead = cleaned.match(/^([0-9]+)/);
  if (lead) {
    const n = Number(lead[1]);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function weiboHotItems(body: Json | undefined): readonly Json[] {
  const blocks = listOf(at(body, "data", "items"));
  for (const block of blocks) {
    const nested = listOf(at(block, "items"));
    if (nested.length > 0) return nested;
  }
  return [];
}

export const SERVES: Record<string, Serves> = {
  "tiktok-web-fetch-user-profile": {
    capability: {
      name: "tiktok.user.profile",
      input: (asked) => ({ query: { uniqueId: handleOf(asked.username) } }),
      output: ({ response }) => {
        const user = at(response.body, "data", "userInfo", "user");
        const stats = at(response.body, "data", "userInfo", "stats");
        return {
          username: textOf(at(user, "uniqueId")),
          id: textOf(at(user, "id")),
          name: textOf(at(user, "nickname")),
          bio: textOf(at(user, "signature")),
          followers: wholeOf(at(stats, "followerCount")),
          following: wholeOf(at(stats, "followingCount")),
          likes: wholeOf(at(stats, "heartCount") ?? at(stats, "heart")),
          videos: wholeOf(at(stats, "videoCount")),
          verified:
            typeof at(user, "verified") === "boolean"
              ? at(user, "verified")
              : undefined,
          image_url:
            textOf(at(user, "avatarLarger")) ??
            textOf(at(user, "avatarMedium")) ??
            textOf(at(user, "avatarThumb")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "userInfo", "user")),
    },
  },
  "douyin-web-fetch-one-video": {
    capability: {
      name: "douyin.video.get",
      input: (asked) => ({ query: { aweme_id: asked.video_id } }),
      output: ({ response }) => {
        const aweme = at(response.body, "data", "aweme_detail");
        const id = textOf(at(aweme, "aweme_id"));
        const stats = at(aweme, "statistics");
        return {
          id,
          description: textOf(at(aweme, "desc")),
          author: textOf(at(aweme, "author", "nickname")),
          url:
            textOf(at(aweme, "share_url")) ??
            (id === undefined
              ? undefined
              : `https://www.douyin.com/video/${id}`),
          created_at: unixSecondsIso(at(aweme, "create_time")),
          likes: wholeOf(at(stats, "digg_count")),
          comments: wholeOf(at(stats, "comment_count")),
          collects: wholeOf(at(stats, "collect_count")),
          shares: wholeOf(at(stats, "share_count")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "aweme_detail")),
    },
  },
  "bilibili-web-fetch-one-video": {
    capability: {
      name: "bilibili.video.get",
      input: (asked) => ({ query: { bv_id: asked.bvid } }),
      output: ({ response }) => {
        const video = at(response.body, "data", "data");
        const bvid = textOf(at(video, "bvid"));
        const stat = at(video, "stat");
        return {
          bvid,
          title: textOf(at(video, "title")),
          url:
            bvid === undefined
              ? undefined
              : `https://www.bilibili.com/video/${bvid}`,
          author: textOf(at(video, "owner", "name")),
          duration_seconds: wholeOf(at(video, "duration")),
          published_at: unixSecondsIso(at(video, "pubdate")),
          views: wholeOf(at(stat, "view")),
          danmaku: wholeOf(at(stat, "danmaku")),
          likes: wholeOf(at(stat, "like")),
          coins: wholeOf(at(stat, "coin")),
          favorites: wholeOf(at(stat, "favorite")),
          comments: wholeOf(at(stat, "reply")),
          shares: wholeOf(at(stat, "share")),
          thumbnail_url: textOf(at(video, "pic")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "bvid")),
    },
  },
  "weibo-app-fetch-hot-search": {
    capability: {
      name: "weibo.trending.list",
      input: (asked) => ({
        query: typeof asked.limit === "number" ? { count: asked.limit } : {},
      }),
      output: ({ response }) => {
        const topics = weiboHotItems(response.body).flatMap((entry, index) => {
          const data = at(entry, "data");
          const title = textOf(at(data, "desc"));
          if (title === undefined) return [];
          const rawHeat =
            textOf(at(data, "desc_extr")) ?? at(data, "desc_extr");
          const heatDigits =
            typeof rawHeat === "string"
              ? rawHeat.replace(/[^0-9]/g, "")
              : typeof rawHeat === "number"
                ? String(rawHeat)
                : "";
          const heat = heatDigits !== "" ? Number(heatDigits) : undefined;
          return [
            {
              rank: index + 1,
              title,
              ...(heat !== undefined && Number.isFinite(heat) ? { heat } : {}),
              ...(textOf(at(data, "icon_desc")) === undefined
                ? {}
                : { label: textOf(at(data, "icon_desc")) }),
            },
          ];
        });
        return { topics };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        weiboHotItems(response.body).length === 0,
    },
  },
  "tiktok-app-v3-fetch-one-video": {
    capability: {
      name: "tiktok.video.get",
      input: (asked) => ({ query: { aweme_id: asked.video_id } }),
      output: ({ response }) => {
        const aweme = at(response.body, "data", "aweme_detail");
        const id = textOf(at(aweme, "aweme_id"));
        const author = textOf(at(aweme, "author", "unique_id"));
        const stats = at(aweme, "statistics");
        return {
          id,
          description: textOf(at(aweme, "desc")),
          author,
          url:
            id !== undefined && author !== undefined
              ? `https://www.tiktok.com/@${author}/video/${id}`
              : textOf(at(aweme, "share_url")),
          created_at: unixSecondsIso(at(aweme, "create_time")),
          views: wholeOf(at(stats, "play_count")),
          likes: wholeOf(at(stats, "digg_count")),
          comments: wholeOf(at(stats, "comment_count")),
          collects: wholeOf(at(stats, "collect_count")),
          shares: wholeOf(at(stats, "share_count")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "aweme_detail", "aweme_id")),
    },
  },
  "tiktok-app-v3-fetch-video-comments": {
    capability: {
      name: "tiktok.video.comments",
      input: (asked) => ({
        query: {
          aweme_id: asked.video_id,
          count: typeof asked.limit === "number" ? asked.limit : 20,
        },
      }),
      output: ({ response }) => ({
        comments: entries(
          at(response.body, "data", "comments"),
          (c) => ({
            id: textOf(at(c, "cid")),
            author:
              textOf(at(c, "user", "unique_id")) ??
              textOf(at(c, "user", "nickname")),
            text: textOf(at(c, "text")),
            likes: wholeOf(at(c, "digg_count")),
            replies: wholeOf(at(c, "reply_comment_total")),
            created_at: unixSecondsIso(at(c, "create_time")),
          }),
          ["id", "text"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "comments")),
    },
  },
  "tiktok-app-v3-fetch-user-search-result": {
    capability: {
      name: "tiktok.users.search",
      input: (asked) => ({
        query: {
          keyword: asked.query,
          count: typeof asked.limit === "number" ? asked.limit : 20,
        },
      }),
      output: ({ response }) => ({
        users: entries(
          listOf(at(response.body, "data", "user_list")).flatMap((entry) => {
            const u = at(entry, "user_info");
            return u !== undefined && u !== null ? [u] : [];
          }),
          (u) => {
            const username = textOf(at(u, "unique_id"));
            return {
              username,
              id: textOf(at(u, "uid")),
              name: textOf(at(u, "nickname")),
              bio: textOf(at(u, "signature")),
              followers: wholeOf(at(u, "follower_count")),
              verified:
                textOf(at(u, "custom_verify")) !== undefined ? true : undefined,
              url:
                username === undefined
                  ? undefined
                  : `https://www.tiktok.com/@${username}`,
            };
          },
          ["username"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "user_list")),
    },
  },
  "tiktok-app-v3-fetch-video-search-result": {
    capability: {
      name: "tiktok.videos.search",
      input: (asked) => ({
        query: {
          keyword: asked.query,
          count: typeof asked.limit === "number" ? asked.limit : 20,
        },
      }),
      output: ({ response }) => ({
        videos: entries(
          listOf(at(response.body, "data", "search_item_list")).flatMap(
            (entry) => {
              const aweme = at(entry, "aweme_info");
              return aweme !== undefined && aweme !== null ? [aweme] : [];
            },
          ),
          (aweme) => {
            const id = textOf(at(aweme, "aweme_id"));
            const author = textOf(at(aweme, "author", "unique_id"));
            const stats = at(aweme, "statistics");
            return {
              id,
              description: textOf(at(aweme, "desc")),
              author,
              url:
                id !== undefined && author !== undefined
                  ? `https://www.tiktok.com/@${author}/video/${id}`
                  : textOf(at(aweme, "share_url")),
              created_at: unixSecondsIso(at(aweme, "create_time")),
              views: wholeOf(at(stats, "play_count")),
              likes: wholeOf(at(stats, "digg_count")),
              comments: wholeOf(at(stats, "comment_count")),
              shares: wholeOf(at(stats, "share_count")),
            };
          },
          ["id"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "search_item_list")),
    },
  },
  "douyin-app-v3-handler-user-profile": {
    capability: {
      name: "douyin.user.profile",
      input: (asked) => ({ query: { sec_user_id: asked.sec_uid } }),
      output: ({ response }) => {
        const u = at(response.body, "data", "user");
        const secUid = textOf(at(u, "sec_uid"));
        return {
          id: textOf(at(u, "uid")),
          sec_uid: secUid,
          name: textOf(at(u, "nickname")),
          handle: textOf(at(u, "unique_id")) ?? textOf(at(u, "short_id")),
          bio: textOf(at(u, "signature")),
          followers: wholeOf(at(u, "follower_count")),
          following: wholeOf(at(u, "following_count")),
          likes: wholeOf(at(u, "total_favorited")),
          videos: wholeOf(at(u, "aweme_count")),
          url:
            secUid === undefined
              ? undefined
              : `https://www.douyin.com/user/${secUid}`,
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "user", "sec_uid")),
    },
  },
  "douyin-app-v3-fetch-video-comments": {
    capability: {
      name: "douyin.video.comments",
      input: (asked) => ({
        query: {
          aweme_id: asked.video_id,
          count: typeof asked.limit === "number" ? asked.limit : 20,
        },
      }),
      output: ({ response }) => ({
        comments: entries(
          at(response.body, "data", "comments"),
          (c) => ({
            id: textOf(at(c, "cid")),
            author: textOf(at(c, "user", "nickname")),
            text: textOf(at(c, "text")),
            likes: wholeOf(at(c, "digg_count")),
            created_at: unixSecondsIso(at(c, "create_time")),
          }),
          ["id", "text"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "comments")),
    },
  },
  "weibo-app-fetch-search-all": {
    capability: {
      name: "weibo.posts.search",
      input: (asked) => ({ query: { query: asked.query, page: 1 } }),
      output: ({ response }) => ({
        posts: entries(
          listOf(at(response.body, "data", "items")).flatMap((entry) => {
            const m = at(entry, "data");
            return at(entry, "category") === "feed" && m !== undefined
              ? [m]
              : [];
          }),
          (m) => {
            const rawId = at(m, "id") ?? at(m, "idstr");
            const id =
              typeof rawId === "string" || typeof rawId === "number"
                ? String(rawId)
                : undefined;
            const uid = textOf(at(m, "user", "idstr"));
            const bid = textOf(at(m, "mblogid"));
            return {
              id,
              author: textOf(at(m, "user", "screen_name")),
              text: textOf(at(m, "text_raw")) ?? textOf(at(m, "text")),
              url:
                uid !== undefined && bid !== undefined
                  ? `https://weibo.com/${uid}/${bid}`
                  : undefined,
              likes: wholeOf(at(m, "attitudes_count")),
              comments: wholeOf(at(m, "comments_count")),
              reposts: wholeOf(at(m, "reposts_count")),
              created_at: isoOf(at(m, "created_at")),
            };
          },
          ["id", "text"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !listOf(at(response.body, "data", "items")).some(
          (entry) => at(entry, "category") === "feed",
        ),
    },
  },
  "zhihu-web-fetch-hot-list": {
    capability: {
      name: "zhihu.trending.list",
      input: (asked) => ({
        query: {
          limit: String(typeof asked.limit === "number" ? asked.limit : 20),
        },
      }),
      output: ({ response }) => {
        const topics = listOf(at(response.body, "data", "data")).flatMap(
          (entry, index) => {
            const target = at(entry, "target");
            const title = textOf(at(target, "title"));
            if (title === undefined) return [];
            const apiUrl = textOf(at(target, "url"));
            const webUrl = apiUrl?.replace(
              "https://api.zhihu.com/questions/",
              "https://www.zhihu.com/question/",
            );
            const excerpt = textOf(at(target, "excerpt"));
            const answers = wholeOf(at(target, "answer_count"));
            const followers = wholeOf(at(target, "follower_count"));
            const heatText = textOf(at(entry, "detail_text"));
            return [
              {
                rank: index + 1,
                title,
                ...(webUrl === undefined ? {} : { url: webUrl }),
                ...(excerpt === undefined ? {} : { excerpt }),
                ...(answers === undefined ? {} : { answers }),
                ...(followers === undefined ? {} : { followers }),
                ...(heatText === undefined ? {} : { heat_text: heatText }),
              },
            ];
          },
        );
        return { topics };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data")),
    },
  },
  // === Paid TikHub multi-platform routes ===
  "instagram-v2-fetch-user-info": {
    capability: {
      name: "instagram.user.profile",
      input: (asked) => ({ query: { username: handleOf(asked.username) } }),
      output: ({ response }) => {
        const u = at(response.body, "data", "data");
        return {
          username: textOf(at(u, "username")),
          id: textOf(at(u, "id")),
          name: textOf(at(u, "full_name")),
          bio: textOf(at(u, "biography")),
          followers: wholeOf(at(u, "follower_count")),
          following: wholeOf(at(u, "following_count")),
          posts: wholeOf(at(u, "media_count")),
          verified:
            typeof at(u, "is_verified") === "boolean"
              ? at(u, "is_verified")
              : undefined,
          image_url:
            textOf(at(u, "profile_pic_url_hd")) ??
            textOf(at(u, "profile_pic_url")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "username")),
    },
  },
  "instagram-v2-fetch-user-posts": {
    capability: {
      name: "instagram.user.posts",
      input: (asked) => ({ query: { username: handleOf(asked.username) } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "data", "data", "items"),
          (item) => {
            const code = textOf(at(item, "code"));
            return {
              id: textOf(at(item, "id")) ?? textOf(at(item, "pk")),
              shortcode: code,
              url:
                code === undefined
                  ? undefined
                  : `https://www.instagram.com/p/${code}/`,
              caption: textOf(at(item, "caption", "text")),
              author: textOf(at(item, "user", "username")),
              created_at: unixSecondsIso(at(item, "taken_at")),
              likes: wholeOf(at(item, "like_count")),
              comments: wholeOf(at(item, "comment_count")),
              views: wholeOf(at(item, "play_count") ?? at(item, "view_count")),
            };
          },
          ["id"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "items")),
    },
  },
  "instagram-v2-fetch-user-reels": {
    capability: {
      name: "instagram.user.reels",
      input: (asked) => ({ query: { username: handleOf(asked.username) } }),
      output: ({ response }) => ({
        reels: entries(
          at(response.body, "data", "data", "items"),
          (m) => {
            const code = textOf(at(m, "code"));
            return {
              id: textOf(at(m, "id")) ?? textOf(at(m, "pk")),
              shortcode: code,
              url:
                code === undefined
                  ? undefined
                  : `https://www.instagram.com/reel/${code}/`,
              caption: textOf(at(m, "caption", "text")),
              author: textOf(at(m, "user", "username")),
              created_at: unixSecondsIso(at(m, "taken_at")),
              plays: wholeOf(at(m, "play_count") ?? at(m, "ig_play_count")),
              likes: wholeOf(at(m, "like_count")),
              comments: wholeOf(at(m, "comment_count")),
            };
          },
          ["id"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "items")),
    },
  },
  "instagram-v1-fetch-post-by-url": {
    capability: {
      name: "instagram.post.get",
      input: (asked) => ({ query: { post_url: asked.url } }),
      output: ({ input, response }) => {
        const m = at(response.body, "data");
        const code = textOf(at(m, "shortcode"));
        return {
          id: textOf(at(m, "id")),
          shortcode: code,
          url:
            code === undefined
              ? String(input.url)
              : `https://www.instagram.com/p/${code}/`,
          author: textOf(at(m, "owner", "username")),
          caption: textOf(
            at(m, "edge_media_to_caption", "edges", 0, "node", "text"),
          ),
          created_at: unixSecondsIso(at(m, "taken_at_timestamp")),
          likes: wholeOf(at(m, "edge_media_preview_like", "count")),
          comments: wholeOf(
            at(m, "edge_media_to_parent_comment", "count") ??
              at(m, "edge_media_to_comment", "count"),
          ),
          views: wholeOf(
            at(m, "video_play_count") ?? at(m, "video_view_count"),
          ),
          is_video:
            typeof at(m, "is_video") === "boolean"
              ? at(m, "is_video")
              : undefined,
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "id")),
    },
  },
  "instagram-v2-fetch-post-comments": {
    capability: {
      name: "instagram.post.comments",
      input: (asked) => ({ query: { code_or_url: String(asked.url) } }),
      output: ({ response }) => ({
        comments: entries(
          at(response.body, "data", "data", "items"),
          (c) => ({
            id: textOf(at(c, "id") ?? at(c, "pk")),
            author: textOf(at(c, "user", "username")),
            text: textOf(at(c, "text")),
            likes: wholeOf(at(c, "comment_like_count")),
            replies: wholeOf(at(c, "child_comment_count")),
            created_at: unixSecondsIso(
              at(c, "created_at_utc") ?? at(c, "created_at"),
            ),
          }),
          ["id", "text"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "items")),
    },
  },
  "instagram-v1-fetch-hashtag-posts": {
    capability: {
      name: "instagram.hashtag.posts",
      input: (asked) => ({
        query: { hashtag: String(asked.hashtag).replace(/^#/, "") },
      }),
      output: ({ response }) => ({
        posts: entries(
          listOf(
            at(
              response.body,
              "data",
              "data",
              "hashtag",
              "edge_hashtag_to_media",
              "edges",
            ),
          ).flatMap((edge) => {
            const node = at(edge, "node");
            return node !== undefined && node !== null ? [node] : [];
          }),
          (node) => {
            const code = textOf(at(node, "shortcode"));
            return {
              id: textOf(at(node, "id")),
              shortcode: code,
              url:
                code === undefined
                  ? undefined
                  : `https://www.instagram.com/p/${code}/`,
              caption: textOf(
                at(node, "edge_media_to_caption", "edges", 0, "node", "text"),
              ),
              author: textOf(at(node, "owner", "username")),
              created_at: unixSecondsIso(at(node, "taken_at_timestamp")),
              likes: wholeOf(
                at(node, "edge_liked_by", "count") ??
                  at(node, "edge_media_preview_like", "count"),
              ),
              comments: wholeOf(at(node, "edge_media_to_comment", "count")),
            };
          },
          ["id"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(
          at(
            response.body,
            "data",
            "data",
            "hashtag",
            "edge_hashtag_to_media",
            "edges",
          ),
        ),
    },
  },
  "tiktok-app-v3-fetch-user-post-videos": {
    capability: {
      name: "tiktok.user.videos",
      input: (asked) => ({
        query: {
          unique_id: handleOf(asked.username),
          count: typeof asked.limit === "number" ? asked.limit : 20,
        },
      }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "data", "aweme_list"),
          (aweme) => {
            const id = textOf(at(aweme, "aweme_id"));
            const author = textOf(at(aweme, "author", "unique_id"));
            const stats = at(aweme, "statistics");
            return {
              id,
              description: textOf(at(aweme, "desc")),
              url:
                id !== undefined && author !== undefined
                  ? `https://www.tiktok.com/@${author}/video/${id}`
                  : textOf(at(aweme, "share_url")),
              created_at: unixSecondsIso(at(aweme, "create_time")),
              views: wholeOf(at(stats, "play_count")),
              likes: wholeOf(at(stats, "digg_count")),
              comments: wholeOf(at(stats, "comment_count")),
              shares: wholeOf(at(stats, "share_count")),
            };
          },
          ["id"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "aweme_list")),
    },
  },
  "youtube-web-v2-get-general-search-v2": {
    capability: {
      name: "youtube.videos.search",
      input: (asked) => ({ query: { keyword: asked.query } }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "data", "videos"),
          (v) => {
            const id = textOf(at(v, "video_id"));
            return {
              id,
              title: textOf(at(v, "title")),
              url:
                id === undefined
                  ? undefined
                  : `https://www.youtube.com/watch?v=${id}`,
              channel: textOf(at(v, "author")),
              channel_id: textOf(at(v, "channel_id")),
              views: compactCount(at(v, "view_count")),
              duration: textOf(at(v, "duration")),
              published_at: textOf(at(v, "published_time")),
              thumbnail_url: textOf(at(v, "thumbnails", 0, "url")),
            };
          },
          ["id", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "videos")),
    },
  },
  "youtube-web-get-channel-info": {
    capability: {
      name: "youtube.channel.profile",
      input: (asked) => ({
        query: { channel_id: String(asked.handle).replace(/^@/, "") },
      }),
      output: ({ input, response }) => {
        const d = at(response.body, "data");
        const id = textOf(at(d, "channel_id"));
        const askedHandle = String(input.handle);
        const isChannelId = /^UC[A-Za-z0-9_-]{20,}$/.test(askedHandle);
        return {
          id,
          handle: isChannelId
            ? undefined
            : askedHandle.startsWith("@")
              ? askedHandle
              : `@${askedHandle}`,
          name: textOf(at(d, "title")),
          url:
            id === undefined
              ? undefined
              : /^UC[A-Za-z0-9_-]{20,}$/.test(id)
                ? `https://www.youtube.com/channel/${id}`
                : `https://www.youtube.com/@${id}`,
          description: textOf(at(d, "description")),
          subscribers: compactCount(at(d, "subscriber_count")),
          videos: compactCount(at(d, "video_count")),
          views: compactCount(at(d, "view_count")),
          country: textOf(at(d, "country")),
          verified:
            typeof at(d, "verified") === "boolean"
              ? at(d, "verified")
              : undefined,
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "title")),
    },
  },
  "youtube-web-v2-get-channel-videos": {
    capability: {
      name: "youtube.channel.videos",
      input: (asked) => ({ query: { channel_id: asked.channel_id } }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "data", "videos"),
          (v) => {
            const id = textOf(at(v, "video_id"));
            return {
              id,
              title: textOf(at(v, "title")),
              url:
                textOf(at(v, "url")) ??
                (id === undefined
                  ? undefined
                  : `https://www.youtube.com/watch?v=${id}`),
              views: compactCount(at(v, "view_count")),
              duration: textOf(at(v, "duration")),
              published_at: textOf(at(v, "published_time")),
              thumbnail_url:
                textOf(at(v, "thumbnail")) ??
                textOf(at(v, "thumbnails", 0, "url")),
            };
          },
          ["id", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "videos")),
    },
  },
  "youtube-web-v2-get-video-info": {
    capability: {
      name: "youtube.video.get",
      input: (asked) => ({ query: { video_id: asked.video_id } }),
      output: ({ input, response }) => {
        const d = at(response.body, "data");
        const id = textOf(at(d, "video_id")) ?? String(input.video_id);
        return {
          id,
          title: textOf(at(d, "title")),
          url: `https://www.youtube.com/watch?v=${id}`,
          description: textOf(at(d, "description")),
          channel: textOf(at(d, "author")),
          channel_id: textOf(at(d, "channel_id")),
          duration_seconds: compactCount(at(d, "length_seconds")),
          views: compactCount(at(d, "view_count")),
          likes: compactCount(at(d, "like_count")),
          published_at: isoOf(at(d, "publish_date")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "title")),
    },
  },
  "reddit-app-fetch-dynamic-search": {
    capability: {
      name: "reddit.posts.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => {
        const edges = listOf(
          at(
            response.body,
            "data",
            "search",
            "dynamic",
            "components",
            "main",
            "edges",
          ),
        );
        const posts = edges.flatMap((edge) =>
          listOf(at(edge, "node", "children")).flatMap((child) => {
            const post = at(child, "post");
            return post !== undefined && post !== null ? [post] : [];
          }),
        );
        return {
          posts: entries(
            posts,
            (post) => {
              const rawId = textOf(at(post, "id"));
              const id = rawId?.replace(/^t3_/, "");
              const permalink = textOf(at(post, "permalink"));
              const url =
                textOf(at(post, "url")) ??
                (permalink === undefined
                  ? undefined
                  : `https://www.reddit.com${permalink}`);
              return {
                id,
                title: textOf(at(post, "postTitle")),
                url,
                subreddit: textOf(at(post, "subreddit", "name")),
                author: textOf(at(post, "authorInfo", "name")),
                score: wholeOf(at(post, "score")),
                comments: wholeOf(at(post, "commentCount")),
                created_at: isoOf(at(post, "createdAt")),
                snippet: textOf(at(post, "content", "markdown"))?.slice(0, 300),
              };
            },
            ["id", "title", "url"],
          ),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(
          at(
            response.body,
            "data",
            "search",
            "dynamic",
            "components",
            "main",
            "edges",
          ),
        ),
    },
  },
  "reddit-app-fetch-subreddit-feed": {
    capability: {
      name: "reddit.subreddit.posts",
      input: (asked) =>
        asked.time !== undefined
          ? new Declined("has no period for a top sort", "time")
          : {
              query: {
                subreddit_name: String(asked.subreddit).replace(/^r\//i, ""),
                ...(typeof asked.sort === "string"
                  ? { sort: asked.sort.toUpperCase() }
                  : {}),
              },
            },
      output: ({ input, response }) => {
        const sub = String(input.subreddit).replace(/^r\//i, "");
        return {
          posts: entries(
            listOf(
              at(response.body, "data", "subredditV3", "elements", "edges"),
            ).flatMap((edge) => {
              const node = at(edge, "node");
              return node !== undefined && node !== null ? [node] : [];
            }),
            (node) => {
              const groupId = textOf(at(node, "groupId"));
              const id = groupId?.replace(/^t3_/, "");
              const cells = listOf(at(node, "cells"));
              const titleCell = cells.find(
                (c) => at(c, "__typename") === "TitleCell",
              );
              const metaCell = cells.find(
                (c) => at(c, "__typename") === "MetadataCell",
              );
              const authorRaw = textOf(at(metaCell, "authorName"));
              return {
                id,
                title: textOf(at(titleCell, "title")),
                url:
                  id === undefined
                    ? undefined
                    : `https://www.reddit.com/r/${sub}/comments/${id}/`,
                subreddit: sub,
                author: authorRaw?.replace(/^u\//, ""),
                created_at: isoOf(at(metaCell, "createdAt")),
              };
            },
            ["id", "title", "url"],
          ),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "subredditV3", "elements", "edges")),
    },
  },
  "twitter-web-fetch-user-profile": {
    capability: {
      name: "x.user.profile",
      input: (asked) => ({ query: { screen_name: handleOf(asked.username) } }),
      output: ({ response }) => {
        const d = at(response.body, "data");
        return {
          username: textOf(at(d, "profile")),
          id: textOf(at(d, "rest_id")),
          name: textOf(at(d, "name")),
          description: textOf(at(d, "desc")),
          location: textOf(at(d, "location")),
          followers: wholeOf(at(d, "sub_count")),
          following: wholeOf(at(d, "friends")),
          tweets: wholeOf(at(d, "statuses_count")),
          verified:
            typeof at(d, "blue_verified") === "boolean"
              ? at(d, "blue_verified")
              : undefined,
          created_at: isoOf(at(d, "created_at")),
          image_url: textOf(at(d, "avatar")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "profile")),
    },
  },
  "twitter-web-fetch-user-post-tweet": {
    capability: {
      name: "x.user.tweets",
      input: (asked) => ({ query: { screen_name: handleOf(asked.username) } }),
      output: ({ input, response }) => {
        const author =
          textOf(at(response.body, "data", "user", "profile")) ??
          handleOf(input.username);
        return {
          tweets: entries(
            at(response.body, "data", "timeline"),
            (t) => {
              const id = textOf(at(t, "tweet_id"));
              return {
                id,
                url:
                  id === undefined
                    ? undefined
                    : `https://x.com/${author}/status/${id}`,
                text: textOf(at(t, "text")),
                author,
                created_at: isoOf(at(t, "created_at")),
                likes: wholeOf(at(t, "favorites")),
                retweets: wholeOf(at(t, "retweets")),
                replies: wholeOf(at(t, "replies")),
                quotes: wholeOf(at(t, "quotes")),
                views: wholeOf(at(t, "views")),
              };
            },
            ["id", "text"],
          ),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "timeline")),
    },
  },
  "twitter-web-fetch-search-timeline": {
    capability: {
      name: "x.tweets.search",
      input: (asked) => ({
        query: {
          keyword: asked.query,
          ...(asked.sort === "latest"
            ? { search_type: "Latest" }
            : asked.sort === "top"
              ? { search_type: "Top" }
              : {}),
        },
      }),
      output: ({ response }) => ({
        tweets: entries(
          at(response.body, "data", "timeline"),
          (t) => {
            const id = textOf(at(t, "tweet_id"));
            const author =
              textOf(at(t, "screen_name")) ??
              textOf(at(t, "user_info", "screen_name"));
            return {
              id,
              url:
                id === undefined
                  ? undefined
                  : author === undefined
                    ? `https://x.com/i/status/${id}`
                    : `https://x.com/${author}/status/${id}`,
              text: textOf(at(t, "text")),
              author,
              created_at: isoOf(at(t, "created_at")),
              likes: wholeOf(at(t, "favorites")),
              retweets: wholeOf(at(t, "retweets")),
              replies: wholeOf(at(t, "replies")),
              quotes: wholeOf(at(t, "quotes")),
              views: wholeOf(at(t, "views")),
            };
          },
          ["id", "text"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "timeline")),
    },
  },
  "twitter-web-fetch-tweet-detail": {
    capability: {
      name: "x.tweet.get",
      input: (asked) => ({ query: { tweet_id: asked.tweet_id } }),
      output: ({ input, response }) => {
        const d = at(response.body, "data");
        const id = textOf(at(d, "conversation_id")) ?? String(input.tweet_id);
        const author = textOf(at(d, "author", "screen_name"));
        return {
          id,
          text: textOf(at(d, "text")),
          url:
            author === undefined
              ? `https://x.com/i/status/${id}`
              : `https://x.com/${author}/status/${id}`,
          author,
          created_at: isoOf(at(d, "created_at")),
          likes: wholeOf(at(d, "likes")),
          retweets: wholeOf(at(d, "retweets")),
          replies: wholeOf(at(d, "replies")),
          quotes: wholeOf(at(d, "quotes")),
          views: wholeOf(at(d, "views")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "text")),
    },
  },
  "twitter-web-fetch-post-comments": {
    capability: {
      name: "x.tweet.replies",
      input: (asked) => ({ query: { tweet_id: asked.tweet_id } }),
      output: ({ response }) => ({
        replies: entries(
          at(response.body, "data", "thread"),
          (item) => {
            const id = textOf(at(item, "id"));
            const author = textOf(at(item, "author", "screen_name"));
            return {
              id,
              text: textOf(at(item, "text")),
              url:
                id === undefined
                  ? undefined
                  : author === undefined
                    ? `https://x.com/i/status/${id}`
                    : `https://x.com/${author}/status/${id}`,
              author,
              created_at: isoOf(at(item, "created_at")),
              likes: wholeOf(at(item, "likes")),
              retweets: wholeOf(at(item, "retweets")),
              replies: wholeOf(at(item, "replies")),
              views: wholeOf(at(item, "views")),
            };
          },
          ["id", "text"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "thread")),
    },
  },
  "linkedin-web-v2-get-user-profile": {
    capability: {
      name: "linkedin.person.profile",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ response }) => {
        const d = at(response.body, "data");
        return {
          name: textOf(at(d, "name")),
          location: textOf(at(d, "city")) ?? textOf(at(d, "location")),
          about: textOf(at(d, "about")),
          followers: wholeOf(at(d, "followers")),
          company:
            textOf(at(d, "current_company", "name")) ??
            textOf(at(d, "current_company_name")),
          image_url: textOf(at(d, "avatar")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "name")),
    },
  },
  "linkedin-web-v2-get-company-profile": {
    capability: {
      name: "linkedin.company.profile",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ response }) => {
        const d = at(response.body, "data");
        return {
          id: textOf(at(d, "company_id")) ?? textOf(at(d, "id")),
          handle: textOf(at(d, "id")),
          name: textOf(at(d, "name")),
          url: textOf(at(d, "url")),
          description: textOf(at(d, "about")),
          slogan: textOf(at(d, "slogan")),
          website: textOf(at(d, "website")),
          industry: textOf(at(d, "industries")),
          followers: wholeOf(at(d, "followers")),
          size: textOf(at(d, "company_size")),
          location: textOf(at(d, "headquarters")),
          image_url: textOf(at(d, "logo")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "name")),
    },
  },
  "linkedin-web-v2-get-company-posts": {
    capability: {
      name: "linkedin.company.posts",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "data", "data"),
          (p) => ({
            id: textOf(at(p, "id")),
            url: textOf(at(p, "url")),
            text: textOf(at(p, "text")),
            published_at:
              isoOf(at(p, "created_at", "date")) ?? isoOf(at(p, "created_at")),
          }),
          ["id", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data")),
    },
  },
  "threads-web-fetch-user-info": {
    capability: {
      name: "threads.user.profile",
      input: (asked) => ({ query: { username: handleOf(asked.username) } }),
      output: ({ response }) => {
        const u = at(response.body, "data", "user");
        return {
          username: textOf(at(u, "username")),
          id: textOf(at(u, "pk")),
          name: textOf(at(u, "full_name")),
          bio: textOf(at(u, "biography")),
          followers: wholeOf(at(u, "follower_count")),
          verified:
            typeof at(u, "is_verified") === "boolean"
              ? at(u, "is_verified")
              : undefined,
          image_url: textOf(at(u, "profile_pic_url")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "user", "username")),
    },
  },
  "threads-web-search-posts": {
    capability: {
      name: "threads.posts.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => ({
        posts: entries(
          listOf(at(response.body, "data", "results")).flatMap((entry) => {
            const p = at(entry, "node", "thread", "thread_items", 0, "post");
            return p !== undefined && p !== null ? [p] : [];
          }),
          (p) => {
            const code = textOf(at(p, "code"));
            const author = textOf(at(p, "user", "username"));
            return {
              id: textOf(at(p, "pk")) ?? textOf(at(p, "id")),
              url:
                code !== undefined && author !== undefined
                  ? `https://www.threads.net/@${author}/post/${code}`
                  : undefined,
              author,
              text: textOf(at(p, "caption", "text")),
              likes: wholeOf(at(p, "like_count")),
              replies: wholeOf(
                at(p, "text_post_app_info", "direct_reply_count"),
              ),
              created_at: unixSecondsIso(at(p, "taken_at")),
            };
          },
          ["id"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "results")),
    },
  },
  "telegram-web-fetch-channel-info": {
    capability: {
      name: "telegram.channel.profile",
      input: (asked) => ({ query: { channel: handleOf(asked.handle) } }),
      output: ({ response }) => {
        const d = at(response.body, "data");
        const handle = textOf(at(d, "username"));
        return {
          handle,
          name: textOf(at(d, "title")),
          url: handle === undefined ? undefined : `https://t.me/${handle}`,
          description: textOf(at(d, "description")),
          subscribers: compactCount(at(d, "subscribers")),
          verified:
            typeof at(d, "verified") === "boolean"
              ? at(d, "verified")
              : undefined,
          image_url: textOf(at(d, "photo")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "username")),
    },
  },
  "telegram-web-fetch-channel-posts": {
    capability: {
      name: "telegram.channel.posts",
      input: (asked) => ({
        query: {
          channel: handleOf(asked.handle),
          limit: typeof asked.limit === "number" ? asked.limit : 20,
        },
      }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "data", "messages"),
          (p) => {
            const rawId = at(p, "id");
            const id =
              typeof rawId === "number" || typeof rawId === "string"
                ? String(rawId)
                : undefined;
            return {
              id,
              url: textOf(at(p, "url")),
              author:
                textOf(at(p, "author")) ??
                textOf(at(response.body, "data", "channel_info", "title")),
              text: textOf(at(p, "text")),
              views: compactCount(at(p, "views")),
              published_at: isoOf(at(p, "date")),
            };
          },
          ["id", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "messages")),
    },
  },
  "douyin-app-v3-fetch-user-post-videos": {
    capability: {
      name: "douyin.user.videos",
      input: (asked) => ({
        query: {
          sec_user_id: asked.sec_uid,
          count: typeof asked.limit === "number" ? asked.limit : 20,
        },
      }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "data", "aweme_list"),
          (aweme) => {
            const id = textOf(at(aweme, "aweme_id"));
            const stats = at(aweme, "statistics");
            return {
              id,
              description: textOf(at(aweme, "desc")),
              author: textOf(at(aweme, "author", "nickname")),
              url:
                id === undefined
                  ? undefined
                  : `https://www.douyin.com/video/${id}`,
              created_at: unixSecondsIso(at(aweme, "create_time")),
              likes: wholeOf(at(stats, "digg_count")),
              comments: wholeOf(at(stats, "comment_count")),
              collects: wholeOf(at(stats, "collect_count")),
              shares: wholeOf(at(stats, "share_count")),
            };
          },
          ["id"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "aweme_list")),
    },
  },
  "bilibili-app-fetch-user-videos": {
    capability: {
      name: "bilibili.user.videos",
      input: (asked) => ({
        query: {
          user_id: asked.user_id,
          ps: typeof asked.limit === "number" ? asked.limit : 20,
        },
      }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "data", "data", "item"),
          (v) => {
            const bvid = textOf(at(v, "bvid"));
            return {
              bvid,
              title: textOf(at(v, "title")),
              url:
                bvid === undefined
                  ? undefined
                  : `https://www.bilibili.com/video/${bvid}`,
              author: textOf(at(v, "author")),
              views: wholeOf(at(v, "play")),
              danmaku: wholeOf(at(v, "danmaku")),
              duration_seconds: wholeOf(at(v, "duration")),
              published_at: unixSecondsIso(at(v, "ctime")),
            };
          },
          ["bvid", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "item")),
    },
  },
  "xiaohongshu-app-v2-search-notes": {
    capability: {
      name: "xiaohongshu.notes.search",
      input: (asked) => ({ query: { keyword: asked.query, page: 1 } }),
      output: ({ response }) => ({
        notes: entries(
          listOf(at(response.body, "data", "data", "items")).flatMap(
            (entry) => {
              const note = at(entry, "note");
              return note !== undefined && note !== null ? [note] : [];
            },
          ),
          (note) => {
            const id = textOf(at(note, "id"));
            return {
              id,
              title:
                textOf(at(note, "title")) ??
                textOf(at(note, "desc"))?.slice(0, 80),
              description: textOf(at(note, "desc")),
              type: textOf(at(note, "type")),
              author: textOf(at(note, "user", "nickname")),
              url:
                id === undefined
                  ? undefined
                  : `https://www.xiaohongshu.com/explore/${id}`,
              likes: wholeOf(at(note, "liked_count")),
              collects: wholeOf(at(note, "collected_count")),
              comments: wholeOf(at(note, "comments_count")),
              shares: wholeOf(at(note, "shared_count")),
              created_at: unixSecondsIso(at(note, "timestamp")),
              image_url: textOf(at(note, "images_list", 0, "url")),
            };
          },
          ["id", "title"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "items")),
    },
  },
  "xiaohongshu-app-v2-get-user-info": {
    capability: {
      name: "xiaohongshu.user.profile",
      input: (asked) => ({ query: { user_id: asked.user_id } }),
      output: ({ response }) => {
        const d = at(response.body, "data", "data");
        const id = textOf(at(d, "userid"));
        return {
          id,
          name:
            textOf(at(d, "nickname")) ?? textOf(at(d, "share_info", "title")),
          red_id: textOf(at(d, "red_id")),
          bio: textOf(at(d, "desc")) ?? textOf(at(d, "user_desc_info", "desc")),
          followers: wholeOf(at(d, "fans")),
          following: wholeOf(at(d, "follows")),
          likes: wholeOf(at(d, "liked")),
          collects: wholeOf(at(d, "collected")),
          url:
            id === undefined
              ? undefined
              : `https://www.xiaohongshu.com/user/profile/${id}`,
          image_url: textOf(at(d, "images")) ?? textOf(at(d, "imageb")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "userid")),
    },
  },
  "xiaohongshu-app-v2-get-note-comments": {
    capability: {
      name: "xiaohongshu.note.comments",
      input: (asked) => ({ query: { note_id: asked.note_id } }),
      output: ({ response }) => ({
        comments: entries(
          at(response.body, "data", "data", "comments"),
          (c) => ({
            id: textOf(at(c, "id")),
            author:
              textOf(at(c, "user", "nickname")) ??
              textOf(at(c, "user", "original_name")),
            text: textOf(at(c, "content")),
            likes: wholeOf(at(c, "like_count")),
            replies: wholeOf(at(c, "sub_comment_count")),
            created_at: unixSecondsIso(at(c, "time")),
          }),
          ["id", "text"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "comments")),
    },
  },
  "kuaishou-app-search-video-v2": {
    capability: {
      name: "kuaishou.videos.search",
      input: (asked) => ({ query: { keyword: asked.query } }),
      output: ({ response }) => ({
        videos: entries(
          listOf(at(response.body, "data", "mixFeeds")).flatMap((entry) => {
            const feed = at(entry, "feed");
            return feed !== undefined && feed !== null ? [feed] : [];
          }),
          (f) => {
            const rawId = at(f, "photo_id");
            const id =
              typeof rawId === "string" || typeof rawId === "number"
                ? String(rawId)
                : undefined;
            return {
              id,
              caption: textOf(at(f, "caption")),
              author: textOf(at(f, "user_name")),
              views: wholeOf(at(f, "view_count")),
              likes: wholeOf(at(f, "like_count")),
              comments: wholeOf(at(f, "comment_count")),
              created_at: isoOf(at(f, "timestamp")),
            };
          },
          ["id"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "mixFeeds")),
    },
  },
  "zhihu-web-fetch-user-info": {
    capability: {
      name: "zhihu.user.profile",
      input: (asked) => ({ query: { user_url_token: asked.url_token } }),
      output: ({ response }) => {
        const d = at(response.body, "data");
        const slug = textOf(at(d, "url_token"));
        return {
          url_token: slug,
          id: textOf(at(d, "id")),
          name: textOf(at(d, "name")),
          headline: textOf(at(d, "headline")),
          followers: wholeOf(at(d, "follower_count")),
          answers: wholeOf(at(d, "answer_count")),
          articles: wholeOf(at(d, "articles_count")),
          url:
            slug === undefined
              ? undefined
              : `https://www.zhihu.com/people/${slug}`,
          image_url: textOf(at(d, "avatar_url")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "url_token")),
    },
  },
  "douyin-xingtu-search-kol-v2": {
    capability: {
      name: "douyin.creators.commercial",
      input: (asked) => ({ query: { keyword: asked.query, page: "1" } }),
      output: ({ response }) => ({
        creators: entries(
          at(response.body, "data", "authors"),
          (a) => {
            const attr = at(a, "attribute_datas");
            return {
              kol_id: textOf(at(a, "star_id")) ?? textOf(at(attr, "id")),
              name: textOf(at(attr, "nick_name")),
              followers: wholeOf(at(attr, "follower")),
              price_20_60s_cny: num(at(attr, "price_20_60")),
              price_60s_plus_cny: num(at(attr, "price_60")),
              expected_plays: wholeOf(at(attr, "expected_play_num")),
              city: textOf(at(attr, "city")),
              ecom_level: textOf(at(attr, "author_ecom_level")),
              avatar_url: textOf(at(attr, "avatar_uri")),
            };
          },
          ["kol_id", "name"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "authors")),
    },
  },
  "douyin-xingtu-kol-audience-portrait-v1": {
    capability: {
      name: "douyin.creator.audience",
      input: (asked) => ({ query: { kolId: asked.kol_id } }),
      output: ({ input, response }) => ({
        kol_id: String(input.kol_id),
        dimensions: entries(
          at(response.body, "data", "distributions"),
          (d) => ({
            dimension: textOf(at(d, "type_display")),
            summary: textOf(at(d, "description")),
            buckets: entries(
              at(d, "distribution_list"),
              (b) => ({
                label: textOf(at(b, "distribution_key")),
                value: num(at(b, "distribution_value")),
              }),
              ["label", "value"],
              20,
            ),
          }),
          ["dimension"],
          20,
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "distributions")),
    },
  },
  "post-xiaohongshu-pgy-get-blogger-list": {
    capability: {
      name: "xiaohongshu.creators.commercial",
      // A page of it has at most 20 creators, so a question for more is one it does not answer.
      input: (asked) =>
        typeof asked.limit === "number" && asked.limit > 20
          ? new Declined("gives at most 20 creators", "limit")
          : {
              body: {
                page_num: 1,
                page_size: typeof asked.limit === "number" ? asked.limit : 20,
                keyword: asked.query,
              },
            },
      output: ({ response }) => ({
        creators: entries(
          at(response.body, "data", "data", "kols"),
          (k) => ({
            user_id: textOf(at(k, "userId")),
            name: textOf(at(k, "name")),
            red_id: textOf(at(k, "redId")),
            location: textOf(at(k, "location")),
            followers: wholeOf(at(k, "fansCount")),
            picture_price_cny: num(at(k, "picturePrice")),
            video_price_cny: num(at(k, "videoPrice")),
            business_notes: wholeOf(at(k, "businessNoteCount")),
            avatar_url: textOf(at(k, "headPhoto")),
          }),
          ["user_id", "name"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "kols")),
    },
  },
  "post-xiaohongshu-pgy-get-blogger-detail": {
    capability: {
      name: "xiaohongshu.creator.commercial",
      input: (asked) => ({ body: { user_id: asked.user_id } }),
      output: ({ input, response }) => {
        const d = at(response.body, "data", "data");
        return {
          user_id: textOf(at(d, "userId")) ?? String(input.user_id),
          name: textOf(at(d, "name")),
          red_id: textOf(at(d, "redId")),
          location: textOf(at(d, "location")),
          followers: wholeOf(at(d, "fansCount")),
          likes_and_collects: wholeOf(at(d, "likeCollectCountInfo")),
          business_notes: wholeOf(at(d, "businessNoteCount")),
          picture_price_cny: num(at(d, "picturePrice")),
          video_price_cny: num(at(d, "videoPrice")),
          avatar_url: textOf(at(d, "headPhoto")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "name")),
    },
  },
  "post-douyin-search-fetch-video-search-v1": {
    capability: {
      name: "douyin.videos.search",
      input: (asked) => ({ body: { keyword: String(asked.query) } }),
      output: ({ response }) => ({
        videos: entries(
          listOf(at(response.body, "data", "data")).flatMap((entry) => {
            const aweme = at(entry, "aweme_info");
            return aweme !== undefined && aweme !== null ? [aweme] : [];
          }),
          (aweme) => {
            const id = textOf(at(aweme, "aweme_id"));
            const stats = at(aweme, "statistics");
            return {
              id,
              description: textOf(at(aweme, "desc")),
              author: textOf(at(aweme, "author", "nickname")),
              url:
                id === undefined
                  ? undefined
                  : `https://www.douyin.com/video/${id}`,
              created_at: unixSecondsIso(at(aweme, "create_time")),
              likes: wholeOf(at(stats, "digg_count")),
              comments: wholeOf(at(stats, "comment_count")),
              collects: wholeOf(at(stats, "collect_count")),
              shares: wholeOf(at(stats, "share_count")),
            };
          },
          ["id"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data")),
    },
  },
  "bilibili-app-fetch-video-comments": {
    capability: {
      name: "bilibili.video.comments",
      input: (asked) => ({ query: { av_id: String(asked.aid) } }),
      output: ({ response }) => ({
        comments: entries(
          at(response.body, "data", "data", "replies"),
          (r) => ({
            id: textOf(at(r, "rpid_str")) ?? textOf(at(r, "rpid")),
            author: textOf(at(r, "member", "uname")),
            text: textOf(at(r, "content", "message")),
            likes: wholeOf(at(r, "like")),
            created_at: unixSecondsIso(at(r, "ctime")),
          }),
          ["id", "text"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "replies")),
    },
  },
  "bilibili-web-fetch-general-search": {
    capability: {
      name: "bilibili.videos.search",
      input: (asked) => ({
        query: {
          keyword: String(asked.query),
          order: "totalrank",
          page: 1,
          page_size: typeof asked.limit === "number" ? asked.limit : 20,
        },
      }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "data", "data", "result"),
          (v) => {
            const bvid = textOf(at(v, "bvid"));
            const rawTitle = textOf(at(v, "title"));
            const pic = textOf(at(v, "pic"));
            return {
              bvid,
              title: rawTitle?.replace(/<\/?em[^>]*>/g, ""),
              url:
                bvid === undefined
                  ? undefined
                  : `https://www.bilibili.com/video/${bvid}`,
              author: textOf(at(v, "author")),
              views: wholeOf(at(v, "play")),
              danmaku: wholeOf(at(v, "danmaku") ?? at(v, "video_review")),
              likes: wholeOf(at(v, "like")),
              duration: textOf(at(v, "duration")),
              published_at: unixSecondsIso(at(v, "pubdate")),
              thumbnail_url:
                pic === undefined
                  ? undefined
                  : pic.startsWith("//")
                    ? `https:${pic}`
                    : pic,
            };
          },
          ["bvid", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data", "result")),
    },
  },
  "zhihu-web-fetch-article-search-v3": {
    capability: {
      name: "zhihu.content.search",
      input: (asked) => ({
        query: {
          keyword: String(asked.query),
          ...(typeof asked.limit === "number"
            ? { limit: String(asked.limit) }
            : {}),
        },
      }),
      output: ({ response }) => ({
        results: entries(
          listOf(at(response.body, "data", "data")).filter(
            (entry) => at(entry, "type") === "search_result",
          ),
          (entry) => {
            const obj = at(entry, "object");
            const rawId = at(obj, "id");
            const id =
              typeof rawId === "string" || typeof rawId === "number"
                ? String(rawId)
                : undefined;
            const rawTitle =
              textOf(at(entry, "highlight", "title")) ??
              textOf(at(obj, "title")) ??
              textOf(at(obj, "question", "name"));
            const rawExcerpt =
              textOf(at(entry, "highlight", "description")) ??
              textOf(at(obj, "excerpt"));
            const qId = textOf(at(obj, "question", "id"));
            const objType = textOf(at(obj, "type"));
            const url =
              objType === "answer" && qId !== undefined && id !== undefined
                ? `https://www.zhihu.com/question/${qId}/answer/${id}`
                : objType === "article" && id !== undefined
                  ? `https://zhuanlan.zhihu.com/p/${id}`
                  : textOf(at(obj, "url"));
            return {
              id,
              type: objType,
              title: rawTitle?.replace(/<\/?em[^>]*>/g, ""),
              excerpt: rawExcerpt?.replace(/<\/?em[^>]*>/g, ""),
              author: textOf(at(obj, "author", "name")),
              upvotes: wholeOf(at(obj, "voteup_count")),
              comments: wholeOf(at(obj, "comment_count")),
              url,
            };
          },
          ["id", "title"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 200 &&
        !filled(at(response.body, "data", "data")),
    },
  },
};
