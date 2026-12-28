import { at, decline, filled, type Json } from "@duang-ai/engine/definition";
import {
  emptyAt,
  entries,
  isoOf,
  listOf,
  num,
  type Serves,
  textOf,
  wholeOf,
} from "../serve";

// What Scrape Creators' public social endpoints give to the `x.*`, `tiktok.*`, `youtube.*`,
// `instagram.*`, `reddit.*`, and `linkedin.*` capabilities, checked against recorded fixtures.

const handleOf = (username: Json | undefined): string =>
  String(username).replace(/^@/, "");

const unixSecondsIso = (value: Json | undefined): string | undefined =>
  typeof value === "number" && Number.isFinite(value)
    ? isoOf(value * 1000)
    : isoOf(value);

const tweetEntry = (
  item: Json,
  withAuthor: boolean,
): Record<string, Json | undefined> => {
  const legacy = at(item, "legacy");
  const id = textOf(at(item, "rest_id")) ?? textOf(at(legacy, "id_str"));
  const author =
    textOf(at(item, "core", "user_results", "result", "core", "screen_name")) ??
    textOf(at(item, "core", "user_results", "result", "legacy", "screen_name"));
  return {
    id,
    url: textOf(at(item, "url")),
    text: textOf(at(legacy, "full_text")),
    ...(withAuthor ? { author } : {}),
    created_at: isoOf(at(legacy, "created_at")),
    likes: wholeOf(at(legacy, "favorite_count")),
    retweets: wholeOf(at(legacy, "retweet_count")),
    replies: wholeOf(at(legacy, "reply_count")),
    quotes: wholeOf(at(legacy, "quote_count")),
    views: wholeOf(at(item, "views", "count")),
  };
};

const tiktokVideoEntry = (
  aweme: Json,
  withAuthor: boolean,
): Record<string, Json | undefined> => {
  const id = textOf(at(aweme, "aweme_id"));
  const author = textOf(at(aweme, "author", "unique_id"));
  const directUrl =
    textOf(at(aweme, "url")) ??
    (author !== undefined && id !== undefined
      ? `https://www.tiktok.com/@${author}/video/${id}`
      : textOf(at(aweme, "share_url")));
  const stats = at(aweme, "statistics");
  return {
    id,
    url: directUrl,
    description: textOf(at(aweme, "desc")),
    ...(withAuthor ? { author } : {}),
    created_at: unixSecondsIso(at(aweme, "create_time")),
    views: wholeOf(at(stats, "play_count")),
    likes: wholeOf(at(stats, "digg_count")),
    comments: wholeOf(at(stats, "comment_count")),
    shares: wholeOf(at(stats, "share_count")),
  };
};

const X_OPERATOR_PREFIX =
  /(?:^|[\s(])(?:-?(?:from|to|since|until|since_id|max_id|since_time|until_time|filter|is|has|lang|list|conversation_id|url|min_faves|min_retweets|min_replies|near|within|geocode|place|source|card_name):|-[A-Za-z0-9_@#"])/i;
const X_BOOLEAN_OR = /\sOR\s/;

function hasXSearchOperators(query: string): boolean {
  return X_OPERATOR_PREFIX.test(query) || X_BOOLEAN_OR.test(query);
}

export const SERVES: Record<string, Serves> = {
  "v1-twitter-profile": {
    capability: {
      name: "x.user.profile",
      input: (asked) => ({ query: { handle: handleOf(asked.username) } }),
      output: ({ response }) => {
        const legacy = at(response.body, "legacy");
        const core = at(response.body, "core");
        const verified =
          at(response.body, "is_blue_verified") === true ||
          at(response.body, "verification", "verified") === true ||
          at(legacy, "verified") === true;
        return {
          username:
            textOf(at(core, "screen_name")) ??
            textOf(at(legacy, "screen_name")),
          id: textOf(at(response.body, "rest_id")),
          name: textOf(at(core, "name")) ?? textOf(at(legacy, "name")),
          description: textOf(at(legacy, "description")),
          location:
            textOf(at(response.body, "location", "location")) ??
            textOf(at(legacy, "location")),
          followers: wholeOf(at(legacy, "followers_count")),
          following: wholeOf(at(legacy, "friends_count")),
          tweets: wholeOf(at(legacy, "statuses_count")),
          verified,
          created_at: isoOf(at(core, "created_at") ?? at(legacy, "created_at")),
          image_url:
            textOf(at(response.body, "avatar", "image_url")) ??
            textOf(at(legacy, "profile_image_url_https")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "legacy"))),
    },
  },
  "v1-twitter-user-tweets": {
    capability: {
      name: "x.user.tweets",
      input: (asked) => ({
        query: { handle: handleOf(asked.username), trim: true },
      }),
      output: ({ response }) => ({
        tweets: entries(
          at(response.body, "tweets"),
          (item) => tweetEntry(item, false),
          ["id", "text"],
        ),
      }),
    },
    noResult: emptyAt("tweets"),
  },
  "v1-twitter-search-posts": {
    capability: {
      name: "x.tweets.search",
      input: (asked) => {
        if (asked.sort === "latest")
          return decline(
            "searches indexed posts and does not sort by latest",
            "sort",
          );
        if (typeof asked.query === "string" && hasXSearchOperators(asked.query))
          return decline(
            "searches indexed posts and does not support X search operators",
            "query",
          );
        return { query: { query: asked.query } };
      },
      output: ({ response }) => ({
        tweets: entries(
          at(response.body, "posts"),
          (item) => tweetEntry(item, true),
          ["id", "text"],
        ),
      }),
    },
    noResult: emptyAt("posts"),
  },
  "v1-tiktok-profile": {
    capability: {
      name: "tiktok.user.profile",
      input: (asked) => ({ query: { handle: handleOf(asked.username) } }),
      output: ({ response }) => {
        const user = at(response.body, "user");
        const stats = at(response.body, "stats");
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
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "user"))),
    },
  },
  "v1-tiktok-search-keyword": {
    capability: {
      name: "tiktok.videos.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "search_item_list"),
          (item) => tiktokVideoEntry(at(item, "aweme_info") ?? item, true),
          ["id"],
        ),
      }),
    },
    noResult: emptyAt("search_item_list"),
  },
  "v3-tiktok-profile-videos": {
    capability: {
      name: "tiktok.user.videos",
      input: (asked) => ({ query: { handle: handleOf(asked.username) } }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "aweme_list"),
          (item) => tiktokVideoEntry(item, false),
          ["id"],
        ),
      }),
    },
    noResult: emptyAt("aweme_list"),
  },
  "v1-youtube-channel": {
    capability: {
      name: "youtube.channel.profile",
      input: (asked) => ({ query: { handle: handleOf(asked.handle) } }),
      output: ({ response }) => ({
        id: textOf(at(response.body, "channelId")),
        handle: textOf(at(response.body, "handle")),
        name: textOf(at(response.body, "name")),
        url: textOf(at(response.body, "channel")),
        description: textOf(at(response.body, "description")),
        subscribers: wholeOf(at(response.body, "subscriberCount")),
        videos: wholeOf(at(response.body, "videoCount")),
        views: wholeOf(at(response.body, "viewCount")),
        country: textOf(at(response.body, "country")),
        verified:
          typeof at(response.body, "isVerified") === "boolean"
            ? at(response.body, "isVerified")
            : undefined,
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "name"))),
    },
  },
  "v1-youtube-search": {
    capability: {
      name: "youtube.videos.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "videos"),
          (item) => ({
            id: textOf(at(item, "id")),
            title: textOf(at(item, "title")),
            url: textOf(at(item, "url")),
            channel: textOf(at(item, "channel", "title")),
            views: wholeOf(at(item, "viewCountInt")),
            duration_seconds: wholeOf(at(item, "lengthSeconds")),
            published_at: isoOf(at(item, "publishedTime")),
            thumbnail_url: textOf(at(item, "thumbnail")),
          }),
          ["id", "title", "url"],
        ),
      }),
    },
    noResult: emptyAt("videos"),
  },
  "v1-youtube-video-transcript": {
    capability: {
      name: "youtube.video.transcript",
      input: (asked) => ({
        query: {
          url: asked.url,
          ...(asked.language === undefined ? {} : { language: asked.language }),
        },
      }),
      output: ({ response }) => ({
        video_id: textOf(at(response.body, "videoId")),
        language: textOf(at(response.body, "language")),
        text: textOf(at(response.body, "transcript_only_text"))?.trim(),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 &&
          !filled(at(response.body, "transcript_only_text"))),
    },
  },
  "v1-instagram-profile": {
    capability: {
      name: "instagram.user.profile",
      input: (asked) => ({ query: { handle: handleOf(asked.username) } }),
      output: ({ response }) => {
        const user = at(response.body, "data", "user");
        return {
          username: textOf(at(user, "username")),
          id: textOf(at(user, "id")),
          name: textOf(at(user, "full_name")),
          bio: textOf(at(user, "biography")),
          followers: wholeOf(at(user, "edge_followed_by", "count")),
          following: wholeOf(at(user, "edge_follow", "count")),
          posts: wholeOf(at(user, "edge_owner_to_timeline_media", "count")),
          verified:
            typeof at(user, "is_verified") === "boolean"
              ? at(user, "is_verified")
              : undefined,
          private:
            typeof at(user, "is_private") === "boolean"
              ? at(user, "is_private")
              : undefined,
          image_url:
            textOf(at(user, "profile_pic_url_hd")) ??
            textOf(at(user, "profile_pic_url")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "data", "user"))),
    },
  },
  "v1-reddit-search": {
    capability: {
      name: "reddit.posts.search",
      input: (asked) => ({ query: { query: asked.query, filter: "posts" } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "posts"),
          (item) => {
            const permalink = textOf(at(item, "permalink"));
            const url =
              textOf(at(item, "url")) ??
              (permalink !== undefined
                ? `https://www.reddit.com${permalink}`
                : undefined);
            const selftext = textOf(at(item, "selftext"));
            return {
              id: textOf(at(item, "id")),
              title: textOf(at(item, "title")),
              url,
              subreddit: textOf(at(item, "subreddit")),
              author: textOf(at(item, "author")),
              score: wholeOf(at(item, "score") ?? at(item, "ups")),
              comments: wholeOf(at(item, "num_comments")),
              created_at:
                isoOf(at(item, "created_at_iso")) ??
                unixSecondsIso(at(item, "created_utc")),
              snippet: selftext?.slice(0, 300),
            };
          },
          ["id", "title", "url"],
        ),
      }),
    },
    noResult: emptyAt("posts"),
  },
  "v1-linkedin-profile": {
    capability: {
      name: "linkedin.person.profile",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ response }) => ({
        name: textOf(at(response.body, "name")),
        location: textOf(at(response.body, "location")),
        about: textOf(at(response.body, "about")),
        followers: wholeOf(at(response.body, "followers")),
        company:
          textOf(at(response.body, "experience", 0, "name")) ??
          textOf(at(response.body, "currentCompany", "name")),
        image_url: textOf(at(response.body, "image")),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "name"))),
    },
  },
  "v1-facebook-ad-library-search-ads": {
    capability: {
      name: "ads.meta.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => ({
        ads: entries(
          at(response.body, "searchResults"),
          (item) => {
            const snap = at(item, "snapshot");
            const platforms = listOf(at(item, "publisher_platform")).filter(
              (p): p is string => typeof p === "string" && p !== "",
            );
            return {
              id:
                textOf(at(item, "ad_archive_id")) ?? textOf(at(item, "ad_id")),
              advertiser:
                textOf(at(item, "page_name")) ?? textOf(at(snap, "page_name")),
              active:
                typeof at(item, "is_active") === "boolean"
                  ? at(item, "is_active")
                  : undefined,
              body: textOf(at(snap, "body", "text")),
              cta: textOf(at(snap, "cta_text")),
              landing_url: textOf(at(snap, "link_url")),
              platforms: platforms.length > 0 ? platforms : undefined,
              started_at:
                isoOf(at(item, "start_date_string")) ??
                unixSecondsIso(at(item, "start_date")),
              ended_at:
                isoOf(at(item, "end_date_string")) ??
                unixSecondsIso(at(item, "end_date")),
            };
          },
          ["id"],
        ),
      }),
    },
    noResult: emptyAt("searchResults"),
  },
  "v1-tiktok-ad-library-search": {
    capability: {
      name: "ads.tiktok.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => ({
        ads: entries(
          at(response.body, "ads"),
          (item) => ({
            id: textOf(at(item, "id")),
            advertiser: textOf(at(item, "name")),
            title: textOf(at(item, "title")),
            url: textOf(at(item, "url")),
            first_shown_at: isoOf(at(item, "first_shown_date")),
            last_shown_at: isoOf(at(item, "last_shown_date")),
            estimated_audience: textOf(at(item, "estimated_audience")),
          }),
          ["id"],
        ),
      }),
    },
    noResult: emptyAt("ads"),
  },
  "v2-instagram-user-posts": {
    capability: {
      name: "instagram.user.posts",
      input: (asked) => ({ query: { handle: handleOf(asked.username) } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "items"),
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
    noResult: emptyAt("items"),
  },
  "v1-instagram-user-reels": {
    capability: {
      name: "instagram.user.reels",
      input: (asked) => ({ query: { handle: handleOf(asked.username) } }),
      output: ({ response }) => ({
        reels: entries(
          listOf(at(response.body, "items")).flatMap((entry) => {
            const m = at(entry, "media") ?? entry;
            return m !== undefined && m !== null ? [m] : [];
          }),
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
    noResult: emptyAt("items"),
  },
  "v1-instagram-post": {
    capability: {
      name: "instagram.post.get",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ input, response }) => {
        const m = at(response.body, "data", "xdt_shortcode_media");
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
              at(m, "comment_count"),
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
        response.status === 404 ||
        (response.status === 200 &&
          !filled(at(response.body, "data", "xdt_shortcode_media", "id"))),
    },
  },
  "v2-instagram-post-comments": {
    capability: {
      name: "instagram.post.comments",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ response }) => ({
        comments: entries(
          at(response.body, "comments"),
          (c) => ({
            id: textOf(at(c, "id")),
            author: textOf(at(c, "user", "username")),
            text: textOf(at(c, "text")),
            likes: wholeOf(at(c, "comment_like_count")),
            replies: wholeOf(at(c, "child_comment_count")),
            created_at: isoOf(at(c, "created_at")),
          }),
          ["id", "text"],
        ),
      }),
    },
    noResult: emptyAt("comments"),
  },
  "v1-instagram-search-hashtag": {
    capability: {
      name: "instagram.hashtag.posts",
      input: (asked) => ({
        query: { hashtag: String(asked.hashtag).replace(/^#/, "") },
      }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "posts"),
          (p) => {
            const code = textOf(at(p, "shortcode"));
            return {
              id: textOf(at(p, "id")),
              shortcode: code,
              url:
                textOf(at(p, "url")) ??
                (code === undefined
                  ? undefined
                  : `https://www.instagram.com/p/${code}/`),
              caption: textOf(at(p, "caption")),
              author: textOf(at(p, "owner", "username")),
              created_at: isoOf(at(p, "taken_at")),
              likes: wholeOf(at(p, "like_count")),
              comments: wholeOf(at(p, "comment_count")),
            };
          },
          ["id"],
        ),
      }),
    },
    noResult: emptyAt("posts"),
  },
  "v2-tiktok-video": {
    capability: {
      name: "tiktok.video.get",
      input: (asked) => ({
        query: {
          url: `https://www.tiktok.com/@tiktok/video/${asked.video_id}`,
        },
      }),
      output: ({ response }) => {
        const aweme = at(response.body, "aweme_detail");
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
        response.status === 404 ||
        (response.status === 200 &&
          !filled(at(response.body, "aweme_detail", "aweme_id"))),
    },
  },
  "v1-tiktok-search-users": {
    capability: {
      name: "tiktok.users.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => ({
        users: entries(
          listOf(at(response.body, "user_list")).flatMap((entry) => {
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
    noResult: emptyAt("user_list"),
  },
  "v1-youtube-channel-videos": {
    capability: {
      name: "youtube.channel.videos",
      input: (asked) => ({ query: { channelId: asked.channel_id } }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "videos"),
          (v) => {
            const id = textOf(at(v, "id"));
            return {
              id,
              title: textOf(at(v, "title")),
              url:
                textOf(at(v, "url")) ??
                (id === undefined
                  ? undefined
                  : `https://www.youtube.com/watch?v=${id}`),
              views: wholeOf(at(v, "viewCountInt")),
              duration: textOf(at(v, "lengthText")),
              published_at:
                isoOf(at(v, "publishedTime")) ?? textOf(at(v, "publishDate")),
              thumbnail_url: textOf(at(v, "thumbnail")),
            };
          },
          ["id", "title", "url"],
        ),
      }),
    },
    noResult: emptyAt("videos"),
  },
  "v1-youtube-video": {
    capability: {
      name: "youtube.video.get",
      input: (asked) => ({
        query: { url: `https://www.youtube.com/watch?v=${asked.video_id}` },
      }),
      output: ({ input, response }) => {
        const b = response.body;
        const id = textOf(at(b, "id")) ?? String(input.video_id);
        const durMs = wholeOf(at(b, "durationMs"));
        return {
          id,
          title: textOf(at(b, "title")),
          url: `https://www.youtube.com/watch?v=${id}`,
          description: textOf(at(b, "description")),
          channel: textOf(at(b, "channel", "title")),
          channel_id: textOf(at(b, "channel", "id")),
          duration_seconds:
            durMs !== undefined ? Math.round(durMs / 1000) : undefined,
          views: wholeOf(at(b, "viewCountInt")),
          likes: wholeOf(at(b, "likeCountInt")),
          comments: wholeOf(at(b, "commentCountInt")),
          published_at: isoOf(at(b, "publishDate")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "title"))),
    },
  },
  "v1-youtube-video-comments": {
    capability: {
      name: "youtube.video.comments",
      input: (asked) => ({
        query: { url: `https://www.youtube.com/watch?v=${asked.video_id}` },
      }),
      output: ({ response }) => ({
        comments: entries(
          at(response.body, "comments"),
          (c) => ({
            id: textOf(at(c, "id")),
            author: textOf(at(c, "author", "name")),
            text: textOf(at(c, "content")),
            likes: wholeOf(at(c, "engagement", "likes")),
            replies: wholeOf(at(c, "engagement", "replies")),
            published_at:
              isoOf(at(c, "publishedTime")) ??
              textOf(at(c, "publishedTimeText")),
          }),
          ["id", "text"],
        ),
      }),
    },
    noResult: emptyAt("comments"),
  },
  "v1-reddit-subreddit": {
    capability: {
      name: "reddit.subreddit.posts",
      input: (asked) => ({
        query: {
          subreddit: String(asked.subreddit).replace(/^r\//i, ""),
          ...(typeof asked.sort === "string" ? { sort: asked.sort } : {}),
          ...(typeof asked.time === "string" ? { timeframe: asked.time } : {}),
        },
      }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "posts"),
          (item) => {
            const permalink = textOf(at(item, "permalink"));
            const url =
              textOf(at(item, "url")) ??
              (permalink === undefined
                ? undefined
                : `https://www.reddit.com${permalink}`);
            return {
              id: textOf(at(item, "id")),
              title: textOf(at(item, "title")),
              url,
              subreddit: textOf(at(item, "subreddit")),
              author: textOf(at(item, "author")),
              text: textOf(at(item, "selftext")),
              score: wholeOf(at(item, "score") ?? at(item, "ups")),
              comments: wholeOf(at(item, "num_comments")),
              created_at:
                isoOf(at(item, "created_at_iso")) ??
                unixSecondsIso(at(item, "created_utc")),
            };
          },
          ["id", "title", "url"],
        ),
      }),
    },
    noResult: emptyAt("posts"),
  },
  "v1-reddit-post-comments": {
    capability: {
      name: "reddit.post.get",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ input, response }) => {
        const post = at(response.body, "post");
        const permalink = textOf(at(post, "permalink"));
        return {
          id: textOf(at(post, "id")),
          title: textOf(at(post, "title")),
          url:
            textOf(at(post, "url")) ??
            (permalink === undefined
              ? String(input.url)
              : `https://www.reddit.com${permalink}`),
          subreddit: textOf(at(post, "subreddit")),
          author: textOf(at(post, "author")),
          text: textOf(at(post, "selftext")),
          score: wholeOf(at(post, "score") ?? at(post, "ups")),
          comment_count: wholeOf(at(post, "num_comments")),
          created_at:
            isoOf(at(post, "created_at_iso")) ??
            unixSecondsIso(at(post, "created_utc")),
          comments: entries(
            at(response.body, "comments"),
            (c) => ({
              id: textOf(at(c, "id")),
              author: textOf(at(c, "author")),
              text: textOf(at(c, "body")),
              score: wholeOf(at(c, "score") ?? at(c, "ups")),
              created_at:
                isoOf(at(c, "created_at_iso")) ??
                unixSecondsIso(at(c, "created_utc")),
            }),
            ["id", "text"],
          ),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "post", "id"))),
    },
  },
  "v1-twitter-tweet": {
    capability: {
      name: "x.tweet.get",
      input: (asked) => ({
        query: { url: `https://x.com/i/status/${asked.tweet_id}` },
      }),
      output: ({ response }) => {
        const b = response.body;
        const legacy = at(b, "legacy");
        const id = textOf(at(b, "rest_id"));
        const author = textOf(
          at(b, "core", "user_results", "result", "core", "screen_name"),
        );
        return {
          id,
          text:
            textOf(
              at(b, "note_tweet", "note_tweet_results", "result", "text"),
            ) ?? textOf(at(legacy, "full_text")),
          url:
            id === undefined
              ? undefined
              : author === undefined
                ? `https://x.com/i/status/${id}`
                : `https://x.com/${author}/status/${id}`,
          author,
          created_at: isoOf(at(legacy, "created_at")),
          likes: wholeOf(at(legacy, "favorite_count")),
          retweets: wholeOf(at(legacy, "retweet_count")),
          replies: wholeOf(at(legacy, "reply_count")),
          quotes: wholeOf(at(legacy, "quote_count")),
          views: wholeOf(at(b, "views", "count")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "rest_id"))),
    },
  },
  "v1-linkedin-company": {
    capability: {
      name: "linkedin.company.profile",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ response }) => {
        const b = response.body;
        const loc = at(b, "location");
        const locParts = [
          textOf(at(loc, "city")),
          textOf(at(loc, "state")),
          textOf(at(loc, "country")),
        ].filter((x): x is string => x !== undefined);
        return {
          id: textOf(at(b, "id")),
          handle: textOf(at(b, "handle")),
          name: textOf(at(b, "name")),
          url: textOf(at(b, "url")),
          description: textOf(at(b, "description")),
          slogan: textOf(at(b, "slogan")),
          website: textOf(at(b, "website")),
          industry: textOf(at(b, "industry")),
          followers: wholeOf(at(b, "followers")),
          size: textOf(at(b, "size")),
          location: locParts.length > 0 ? locParts.join(", ") : undefined,
          image_url: textOf(at(b, "logo")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "name"))),
    },
  },
  "v1-linkedin-company-posts": {
    capability: {
      name: "linkedin.company.posts",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "posts"),
          (p) => ({
            id: textOf(at(p, "id")),
            url: textOf(at(p, "url")),
            text: textOf(at(p, "text")),
            published_at: isoOf(at(p, "datePublished")),
          }),
          ["id", "url"],
        ),
      }),
    },
    noResult: emptyAt("posts"),
  },
  "v1-linkedin-search-posts": {
    capability: {
      name: "linkedin.posts.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "posts"),
          (p) => ({
            id: textOf(at(p, "activityUrn")) ?? textOf(at(p, "contentUrn")),
            url: textOf(at(p, "url")),
            author: textOf(at(p, "author", "name")),
            author_url: textOf(at(p, "author", "url")),
            text: textOf(at(p, "description")),
            likes: wholeOf(at(p, "likeCount")),
            comments: wholeOf(at(p, "commentCount")),
            published_at: isoOf(at(p, "datePublished")),
          }),
          ["url"],
        ),
      }),
    },
    noResult: emptyAt("posts"),
  },
  "v1-linkedin-ads-search": {
    capability: {
      name: "ads.linkedin.search",
      input: (asked) => ({
        query: {
          ...(typeof asked.company === "string"
            ? { company: asked.company }
            : {}),
          ...(typeof asked.keyword === "string"
            ? { keyword: asked.keyword }
            : {}),
        },
      }),
      output: ({ response }) => ({
        ads: entries(
          at(response.body, "ads"),
          (a) => ({
            id: textOf(at(a, "id")),
            advertiser: textOf(at(a, "advertiser")) ?? textOf(at(a, "poster")),
            headline: textOf(at(a, "headline")),
            body: textOf(at(a, "description")),
            ad_type: textOf(at(a, "adType")),
            url: textOf(at(a, "url")),
            image_url: textOf(at(a, "image")),
          }),
          ["id"],
        ),
      }),
    },
    noResult: emptyAt("ads"),
  },
  "v1-facebook-profile": {
    capability: {
      name: "facebook.page.profile",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ response }) => {
        const b = response.body;
        return {
          id: textOf(at(b, "id")),
          name: textOf(at(b, "name")),
          url: textOf(at(b, "url")),
          category: textOf(at(b, "category")),
          intro: textOf(at(b, "pageIntro")),
          website: textOf(at(b, "website")),
          followers: wholeOf(at(b, "followerCount")),
          likes: wholeOf(at(b, "likeCount")),
          image_url:
            textOf(at(b, "profilePicLarge")) ??
            textOf(at(b, "profilePicMedium")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "name"))),
    },
  },
  "v1-facebook-profile-posts": {
    capability: {
      name: "facebook.page.posts",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "posts"),
          (p) => ({
            id: textOf(at(p, "id")),
            url: textOf(at(p, "url")) ?? textOf(at(p, "permalink")),
            author: textOf(at(p, "author", "name")),
            text: textOf(at(p, "text")),
            reactions: wholeOf(at(p, "reactionCount")),
            comments: wholeOf(at(p, "commentCount")),
            shares: wholeOf(at(p, "share_count")),
            created_at: unixSecondsIso(
              at(p, "publishTime") ?? at(p, "creation_time"),
            ),
          }),
          ["id"],
        ),
      }),
    },
    noResult: emptyAt("posts"),
  },
  "v1-threads-profile": {
    capability: {
      name: "threads.user.profile",
      input: (asked) => ({ query: { handle: handleOf(asked.username) } }),
      output: ({ response }) => {
        const b = response.body;
        return {
          username: textOf(at(b, "username")),
          id: textOf(at(b, "pk")),
          name: textOf(at(b, "full_name")),
          bio: textOf(at(b, "biography")),
          followers: wholeOf(at(b, "follower_count")),
          verified:
            typeof at(b, "is_verified") === "boolean"
              ? at(b, "is_verified")
              : undefined,
          image_url: textOf(at(b, "profile_pic_url")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "username"))),
    },
  },
  "v1-threads-user-posts": {
    capability: {
      name: "threads.user.posts",
      input: (asked) => ({ query: { handle: handleOf(asked.username) } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "posts"),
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
    noResult: emptyAt("posts"),
  },
  "v1-threads-search": {
    capability: {
      name: "threads.posts.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "posts"),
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
    noResult: emptyAt("posts"),
  },
  "v1-pinterest-search": {
    capability: {
      name: "pinterest.pins.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => ({
        pins: entries(
          at(response.body, "pins"),
          (p) => ({
            id: textOf(at(p, "id")),
            url: textOf(at(p, "url")),
            title: textOf(at(p, "title")) ?? textOf(at(p, "grid_title")),
            description:
              textOf(at(p, "description")) ?? textOf(at(p, "auto_alt_text")),
            pinner: textOf(at(p, "pinner", "username")),
            link: textOf(at(p, "link")),
            domain: textOf(at(p, "domain")),
            image_url:
              textOf(at(p, "images", "orig", "url")) ??
              textOf(at(p, "images", "736x", "url")),
            created_at: isoOf(at(p, "created_at")),
          }),
          ["id", "url"],
        ),
      }),
    },
    noResult: emptyAt("pins"),
  },
  "v1-bluesky-profile": {
    capability: {
      name: "bluesky.user.profile",
      input: (asked) => ({ query: { handle: handleOf(asked.handle) } }),
      output: ({ response }) => {
        const b = response.body;
        return {
          handle: textOf(at(b, "handle")),
          did: textOf(at(b, "did")),
          name: textOf(at(b, "displayName")),
          bio: textOf(at(b, "description")),
          followers: wholeOf(at(b, "followersCount")),
          following: wholeOf(at(b, "followsCount")),
          posts: wholeOf(at(b, "postsCount")),
          created_at: isoOf(at(b, "createdAt")),
          image_url: textOf(at(b, "avatar")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "handle"))),
    },
  },
  "v1-bluesky-user-posts": {
    capability: {
      name: "bluesky.user.posts",
      input: (asked) => ({ query: { handle: handleOf(asked.handle) } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "feed"),
          (p) => {
            const uri = textOf(at(p, "uri"));
            const author = textOf(at(p, "author", "handle"));
            const rkey = uri?.split("/").pop();
            return {
              uri,
              url:
                author !== undefined && rkey !== undefined
                  ? `https://bsky.app/profile/${author}/post/${rkey}`
                  : undefined,
              author,
              text: textOf(at(p, "record", "text")),
              likes: wholeOf(at(p, "likeCount")),
              reposts: wholeOf(at(p, "repostCount")),
              replies: wholeOf(at(p, "replyCount")),
              created_at:
                isoOf(at(p, "record", "createdAt")) ??
                isoOf(at(p, "indexedAt")),
            };
          },
          ["uri", "text"],
        ),
      }),
    },
    noResult: emptyAt("feed"),
  },
  "v1-telegram-channel": {
    capability: {
      name: "telegram.channel.profile",
      input: (asked) => ({ query: { handle: handleOf(asked.handle) } }),
      output: ({ response }) => {
        const b = response.body;
        return {
          handle: textOf(at(b, "handle")),
          name: textOf(at(b, "name")),
          url: textOf(at(b, "url")),
          description: textOf(at(b, "description")),
          subscribers: wholeOf(at(b, "subscriber_count")),
          verified:
            typeof at(b, "is_verified") === "boolean"
              ? at(b, "is_verified")
              : undefined,
          image_url: textOf(at(b, "avatar_url")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 404 ||
        (response.status === 200 && !filled(at(response.body, "handle"))),
    },
  },
  "v1-telegram-channel-posts": {
    capability: {
      name: "telegram.channel.posts",
      input: (asked) => ({ query: { handle: handleOf(asked.handle) } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "posts"),
          (p) => ({
            id: textOf(at(p, "id")),
            url: textOf(at(p, "url")),
            author: textOf(at(p, "author_name")),
            text: textOf(at(p, "text")),
            views: wholeOf(at(p, "view_count")),
            reactions: wholeOf(at(p, "reaction_count")),
            published_at: isoOf(at(p, "published_at")),
          }),
          ["id", "url"],
        ),
      }),
    },
    noResult: emptyAt("posts"),
  },
  "v1-google-company-ads": {
    capability: {
      name: "ads.google.search",
      input: (asked) => ({ query: { domain: asked.domain } }),
      output: ({ response }) => ({
        ads: entries(
          at(response.body, "ads"),
          (a) => ({
            id: textOf(at(a, "creativeId")) ?? textOf(at(a, "advertiserId")),
            advertiser: textOf(at(a, "advertiserName")),
            domain: textOf(at(a, "domain")),
            format: textOf(at(a, "format")),
            url: textOf(at(a, "adUrl")),
            image_url: textOf(at(a, "imageUrl")),
            first_shown_at: isoOf(at(a, "firstShown")),
            last_shown_at: isoOf(at(a, "lastShown")),
          }),
          ["id"],
        ),
      }),
    },
    noResult: emptyAt("ads"),
  },
  "v1-tiktok-shop-search": {
    capability: {
      name: "tiktok.shop.search",
      input: (asked) => ({
        query: {
          query: asked.query,
          ...(typeof asked.region === "string" ? { region: asked.region } : {}),
        },
      }),
      output: ({ response }) => ({
        products: entries(
          at(response.body, "products"),
          (p) => {
            const id = textOf(at(p, "product_id"));
            const pi = at(p, "product_price_info");
            return {
              id,
              title: textOf(at(p, "title")),
              url: textOf(at(p, "seo_url", "canonical_url")),
              price: num(at(pi, "sale_price_decimal")),
              currency: textOf(at(pi, "currency_name")),
              shop: textOf(at(p, "seller_info", "shop_name")),
              sold_count: wholeOf(at(p, "sold_info", "sold_count")),
              image_url: textOf(at(p, "image", "url_list", 0)),
            };
          },
          ["id", "title"],
        ),
      }),
    },
    noResult: emptyAt("products"),
  },
  "v1-github-trending-repositories": {
    capability: {
      name: "github.trending.list",
      input: (asked) => ({
        query:
          typeof asked.language === "string"
            ? { language: asked.language }
            : {},
      }),
      output: ({ response }) => ({
        repositories: entries(
          at(response.body, "repositories"),
          (r) => ({
            rank: wholeOf(at(r, "rank")),
            full_name: textOf(at(r, "full_name")),
            url: textOf(at(r, "url")),
            description: textOf(at(r, "description")),
            language: textOf(at(r, "language")),
            stars: wholeOf(at(r, "stars_count")),
            forks: wholeOf(at(r, "forks_count")),
            stars_today: wholeOf(at(r, "stars_today")),
          }),
          ["full_name", "url"],
        ),
      }),
    },
    noResult: emptyAt("repositories"),
  },
  "v1-spotify-search": {
    capability: {
      name: "spotify.tracks.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => ({
        tracks: entries(
          at(response.body, "tracksV2"),
          (t) => {
            const id = textOf(at(t, "id"));
            return {
              id,
              name: textOf(at(t, "name")),
              url:
                id === undefined
                  ? undefined
                  : `https://open.spotify.com/track/${id}`,
              album: textOf(at(t, "albumOfTrack", "name")),
              duration_ms: wholeOf(at(t, "duration", "totalMilliseconds")),
            };
          },
          ["id", "name", "url"],
        ),
      }),
    },
    noResult: emptyAt("tracksV2"),
  },
  "v1-tiktok-shop-product-reviews": {
    capability: {
      name: "tiktok.shop.reviews",
      input: (asked) => ({
        query: {
          product_id: asked.product_id,
          region: typeof asked.region === "string" ? asked.region : "US",
        },
      }),
      output: ({ response }) => ({
        reviews: entries(
          at(response.body, "product_reviews"),
          (r) => {
            const ts = wholeOf(at(r, "review_time"));
            return {
              id: textOf(at(r, "review_id")),
              author: textOf(at(r, "reviewer_name")),
              text: textOf(at(r, "review_text")),
              rating: num(at(r, "review_rating")),
              verified_purchase:
                typeof at(r, "is_verified_purchase") === "boolean"
                  ? at(r, "is_verified_purchase")
                  : undefined,
              sku: textOf(at(r, "sku_specification")),
              published_at: ts === undefined ? undefined : isoOf(ts),
            };
          },
          ["id", "text"],
        ),
      }),
    },
    noResult: emptyAt("product_reviews"),
  },
  "v1-tiktok-video-transcript": {
    capability: {
      name: "tiktok.video.transcript",
      input: (asked) => ({
        query: {
          url: asked.url,
          use_ai_as_fallback: "true",
          ...(typeof asked.language === "string"
            ? { language: asked.language }
            : {}),
        },
      }),
      output: ({ input, response }) => ({
        id: textOf(at(response.body, "id")),
        url: textOf(at(response.body, "url")) ?? String(input.url),
        text: textOf(at(response.body, "transcript")),
        duration_seconds: num(at(response.body, "duration_seconds")),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 && !filled(at(response.body, "transcript")),
    },
  },
  "v2-instagram-media-transcript": {
    capability: {
      name: "instagram.post.transcript",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ response }) => {
        const first = at(response.body, "transcripts", 0);
        return {
          id: textOf(at(first, "id")),
          shortcode: textOf(at(first, "shortcode")),
          text: textOf(at(first, "text")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        !filled(at(response.body, "transcripts", 0, "text")),
    },
  },
  "v1-facebook-ad-library-ad-transcript": {
    capability: {
      name: "ads.meta.transcript",
      input: (asked) => ({ query: { id: asked.ad_id } }),
      output: ({ input, response }) => ({
        ad_id: textOf(at(response.body, "ad_id")) ?? String(input.ad_id),
        url: textOf(at(response.body, "url")),
        text: textOf(at(response.body, "transcript")),
      }),
    },
    noResult: {
      when: ({ response }) =>
        response.status === 200 && !filled(at(response.body, "transcript")),
    },
  },
  "v1-find-creator-emails": {
    capability: {
      name: "creators.email.find",
      input: (asked) => ({
        query: {
          platform: asked.platform,
          handle: String(asked.handle).replace(/^@/, ""),
        },
      }),
      output: ({ input, response }) => ({
        platform:
          textOf(at(response.body, "source", "platform")) ??
          String(input.platform),
        handle:
          textOf(at(response.body, "source", "handle")) ??
          String(input.handle).replace(/^@/, ""),
        profile_url: textOf(at(response.body, "source", "url")),
        emails: entries(
          at(response.body, "emails"),
          (item) => {
            const sources = listOf(at(item, "sources")).flatMap((s) => {
              const u = textOf(at(s, "url"));
              return u === undefined ? [] : [u];
            });
            return {
              email: textOf(at(item, "email")),
              ...(sources.length > 0 ? { source_urls: sources } : {}),
            };
          },
          ["email"],
          20,
        ),
        linked_profiles: listOf(
          at(response.body, "source_linked_profile_urls"),
        ).flatMap((u) => (typeof u === "string" && u !== "" ? [u] : [])),
      }),
    },
    noResult: emptyAt("emails"),
  },
};
