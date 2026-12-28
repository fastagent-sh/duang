import {
  at,
  Declined,
  decline,
  filled,
  type Json,
} from "@duang-ai/engine/definition";
import {
  entries,
  isoOf,
  listOf,
  num,
  type Serves,
  textOf,
  wholeOf,
} from "../serve";

// What Just One API's social and e-commerce endpoints give to capabilities, checked against
// recorded responses in `fixtures/`.

const handleOf = (username: Json | undefined): string =>
  String(username).replace(/^@/, "");

const JUSTONE_AMAZON_COUNTRIES = new Set([
  "US",
  "AU",
  "BR",
  "CA",
  "CN",
  "FR",
  "DE",
  "IN",
  "IT",
  "MX",
  "NL",
  "SG",
  "ES",
  "TR",
  "AE",
  "GB",
  "JP",
  "SA",
  "PL",
  "SE",
  "BE",
  "EG",
  "ZA",
  "IE",
]);

function amazonCountryOf(country: Json | undefined): string | Declined {
  const raw =
    typeof country === "string" && country.trim() !== ""
      ? country.trim().toUpperCase()
      : "US";
  const normalized = raw === "UK" ? "GB" : raw;
  if (!JUSTONE_AMAZON_COUNTRIES.has(normalized)) {
    return decline(`does not cover Amazon marketplace ${raw}`, "country");
  }
  return normalized;
}

const unixSecondsIso = (value: Json | undefined): string | undefined =>
  typeof value === "number" && Number.isFinite(value)
    ? isoOf(value * 1000)
    : isoOf(value);

function parseDurationSeconds(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const parts = text.split(":").map(Number);
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n)))
    return undefined;
  return parts.reduce((acc, part) => acc * 60 + part, 0);
}

function parseViewsText(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const digits = text.replace(/[^0-9]/g, "");
  return digits === "" ? undefined : Number(digits);
}

function youtubeVideoIdOf(address: string): string | undefined {
  try {
    const parsed = new URL(address);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = parsed.pathname.replace(/^\//, "").split("/")[0];
      return id && id.length > 0 ? id : undefined;
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      const v = parsed.searchParams.get("v");
      if (v) return v;
      const match = parsed.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/);
      return match?.[1];
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function stripSrt(content: string): string {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line !== "" &&
        !/^\d+$/.test(line) &&
        !/^\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/.test(line),
    )
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function redditPostsOf(body: Json | undefined): Json[] {
  const edges = listOf(
    at(body, "data", "search", "dynamic", "components", "main", "edges"),
  );
  const posts: Json[] = [];
  for (const edge of edges) {
    for (const child of listOf(at(edge, "node", "children"))) {
      const post = at(child, "post");
      if (post !== undefined && post !== null) posts.push(post);
    }
  }
  return posts;
}

export const SERVES: Record<string, Serves> = {
  "tiktok-get-user-detail-v1": {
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "userInfo", "user")),
    },
  },
  "tiktok-search-post-v1": {
    capability: {
      name: "tiktok.videos.search",
      input: (asked) => ({ query: { keyword: asked.query } }),
      output: ({ response }) => {
        const rawList = filled(at(response.body, "data", "search_item_list"))
          ? at(response.body, "data", "search_item_list")
          : at(response.body, "data", "aweme_list");
        return {
          videos: entries(
            rawList,
            (item) => {
              const aweme = at(item, "aweme_info") ?? item;
              const id = textOf(at(aweme, "aweme_id"));
              const author = textOf(at(aweme, "author", "unique_id"));
              const stats = at(aweme, "statistics");
              return {
                id,
                url:
                  author !== undefined && id !== undefined
                    ? `https://www.tiktok.com/@${author}/video/${id}`
                    : textOf(at(aweme, "share_url")),
                description: textOf(at(aweme, "desc")),
                author,
                created_at: unixSecondsIso(at(aweme, "create_time")),
                views: wholeOf(at(stats, "play_count")),
                likes: wholeOf(at(stats, "digg_count")),
                comments: wholeOf(at(stats, "comment_count")),
                shares: wholeOf(at(stats, "share_count")),
              };
            },
            ["id"],
          ),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "search_item_list")) &&
        !filled(at(response.body, "data", "aweme_list")),
    },
  },
  "instagram-get-user-detail-v1": {
    capability: {
      name: "instagram.user.profile",
      input: (asked) => ({ query: { username: handleOf(asked.username) } }),
      output: ({ response }) => {
        const user = at(response.body, "data", "data", "user");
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "data", "user")),
    },
  },
  "youtube-search-v1": {
    capability: {
      name: "youtube.videos.search",
      input: (asked) => ({ query: { keyword: asked.query } }),
      output: ({ response }) => {
        const videosOnly = listOf(at(response.body, "data", "items")).filter(
          (item) => textOf(at(item, "type")) === "video",
        );
        return {
          videos: entries(
            videosOnly,
            (item) => {
              const id = textOf(at(item, "id"));
              return {
                id,
                title: textOf(at(item, "title")),
                url:
                  id === undefined
                    ? undefined
                    : `https://www.youtube.com/watch?v=${id}`,
                channel: textOf(at(item, "channel", "name")),
                views: parseViewsText(textOf(at(item, "viewCountText"))),
                duration_seconds: parseDurationSeconds(
                  textOf(at(item, "lengthText")),
                ),
                thumbnail_url: textOf(at(item, "thumbnails", 0, "url")),
              };
            },
            ["id", "title", "url"],
          ),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "items")),
    },
  },
  "youtube-get-video-captions-v1": {
    capability: {
      name: "youtube.video.transcript",
      input: (asked) => {
        const videoId = youtubeVideoIdOf(String(asked.url));
        if (videoId === undefined)
          return decline(
            "needs a YouTube video URL containing a video id",
            "url",
          );
        return {
          query: {
            videoId,
            ...(asked.language === undefined
              ? {}
              : { languageCode: asked.language }),
          },
        };
      },
      output: ({ response }) => {
        const raw = textOf(at(response.body, "data", "content"));
        const format = textOf(at(response.body, "data", "format"));
        const text =
          raw === undefined
            ? undefined
            : format === "srt"
              ? stripSrt(raw)
              : raw.trim();
        return {
          video_id: textOf(at(response.body, "data", "video_id")),
          language:
            textOf(at(response.body, "data", "language_code")) ??
            textOf(at(response.body, "data", "language_name")),
          text: text === "" ? undefined : text,
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "content")),
    },
  },
  "reddit-search-v1": {
    capability: {
      name: "reddit.posts.search",
      input: (asked) => ({ query: { keyword: asked.query } }),
      output: ({ response }) => ({
        posts: entries(
          redditPostsOf(response.body),
          (post) => {
            const rawId = textOf(at(post, "id"));
            const id = rawId?.replace(/^t3_/, "");
            const permalink = textOf(at(post, "permalink"));
            const url =
              textOf(at(post, "url")) ??
              (permalink !== undefined
                ? `https://www.reddit.com${permalink}`
                : undefined);
            const snippet =
              textOf(at(post, "content", "preview")) ??
              textOf(at(post, "content", "markdown"))?.slice(0, 300);
            return {
              id,
              title: textOf(at(post, "postTitle")),
              url,
              subreddit: textOf(at(post, "subreddit", "name")),
              author: textOf(at(post, "authorInfo", "name")),
              score: wholeOf(at(post, "score")),
              comments: wholeOf(at(post, "commentCount")),
              created_at: isoOf(at(post, "createdAt")),
              snippet,
            };
          },
          ["id", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        redditPostsOf(response.body).length === 0,
    },
  },
  "twitter-search-v1": {
    capability: {
      name: "x.tweets.search",
      input: (asked) => ({
        query: {
          keyword: asked.query,
          searchType: asked.sort === "top" ? "TOP" : "LATEST",
        },
      }),
      output: ({ response }) => ({
        tweets: entries(
          at(response.body, "data", "timeline"),
          (item) => {
            const id = textOf(at(item, "tweet_id"));
            const author = textOf(at(item, "screen_name"));
            return {
              id,
              url:
                id !== undefined && author !== undefined
                  ? `https://x.com/${author}/status/${id}`
                  : undefined,
              text: textOf(at(item, "text")),
              author,
              created_at: isoOf(at(item, "created_at")),
              likes: wholeOf(at(item, "favorites")),
              retweets: wholeOf(at(item, "retweets")),
              replies: wholeOf(at(item, "replies")),
              quotes: wholeOf(at(item, "quotes")),
              views: wholeOf(at(item, "views")),
            };
          },
          ["id", "text"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "timeline")),
    },
  },
  "amazon-search-products-v1": {
    capability: {
      name: "amazon.products.search",
      input: (asked) => {
        const country = amazonCountryOf(asked.country);
        return country instanceof Declined
          ? country
          : { query: { keyword: asked.query, country } };
      },
      output: ({ response }) => ({
        products: entries(
          at(response.body, "data", "products"),
          (item) => {
            const asin = textOf(at(item, "asin"));
            const rawPrice = textOf(at(item, "product_price"));
            const price =
              rawPrice === undefined
                ? undefined
                : num(rawPrice.replace(/[^0-9.]/g, ""));
            return {
              asin,
              title: textOf(at(item, "product_title")),
              url:
                textOf(at(item, "product_url")) ??
                (asin === undefined
                  ? undefined
                  : `https://www.amazon.com/dp/${asin}`),
              price,
              currency: textOf(at(item, "currency")),
              rating: num(at(item, "product_star_rating")),
              ratings_count: wholeOf(at(item, "product_num_ratings")),
              bought_past_month: textOf(at(item, "sales_volume")),
              is_best_seller:
                typeof at(item, "is_best_seller") === "boolean"
                  ? at(item, "is_best_seller")
                  : undefined,
              image_url: textOf(at(item, "product_photo")),
            };
          },
          ["asin", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "products")),
    },
  },
  "douyin-search-video-v4": {
    capability: {
      name: "douyin.videos.search",
      input: (asked) => ({ query: { keyword: asked.query } }),
      output: ({ response }) => ({
        videos: entries(
          listOf(at(response.body, "data", "business_data")).flatMap(
            (entry) => {
              const aweme = at(entry, "data", "aweme_info");
              return aweme !== undefined && aweme !== null ? [aweme] : [];
            },
          ),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "business_data")),
    },
  },
  "douyin-get-video-detail-v2": {
    capability: {
      name: "douyin.video.get",
      input: (asked) => ({ query: { videoId: asked.video_id } }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "aweme_detail")),
    },
  },
  "douyin-hot-search-v1": {
    capability: {
      name: "douyin.trending.list",
      input: (asked) => ({
        query:
          typeof asked.keyword === "string" ? { keyword: asked.keyword } : {},
      }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "data", "content_list"),
          (item) => {
            const attr = at(item, "attribute_datas");
            const createRaw = textOf(at(attr, "item_create_time"));
            const createNum =
              createRaw !== undefined ? Number(createRaw) : undefined;
            return {
              id: textOf(at(item, "id")),
              title: textOf(at(attr, "item_title")),
              author: textOf(at(item, "user_info", "nick_name")),
              views: wholeOf(at(attr, "vv_all")),
              likes: wholeOf(at(attr, "like_cnt_all")),
              comments: wholeOf(at(attr, "comment_cnt_all")),
              shares: wholeOf(at(attr, "share_cnt_all")),
              created_at:
                createNum !== undefined && Number.isFinite(createNum)
                  ? isoOf(createNum * 1000)
                  : undefined,
            };
          },
          ["id", "title"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "content_list")),
    },
  },
  "xiaohongshu-search-note-v2": {
    capability: {
      name: "xiaohongshu.notes.search",
      input: (asked) => ({ query: { keyword: asked.query, page: 1 } }),
      output: ({ response }) => ({
        notes: entries(
          listOf(at(response.body, "data", "items")).flatMap((entry) => {
            const note = at(entry, "note");
            return note !== undefined && note !== null ? [note] : [];
          }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "items")),
    },
  },
  "taobao-search-item-list-v1": {
    capability: {
      name: "taobao.products.search",
      input: (asked) => ({ query: { keyword: asked.query } }),
      output: ({ response }) => ({
        products: entries(
          at(response.body, "data", "model", "itemList"),
          (item) => {
            const rawId = at(item, "itemId");
            const id =
              typeof rawId === "number" || typeof rawId === "string"
                ? String(rawId)
                : undefined;
            return {
              id,
              title: textOf(at(item, "itemName")),
              url:
                id === undefined
                  ? undefined
                  : `https://item.taobao.com/item.htm?id=${id}`,
              price_cny:
                num(at(item, "discntPriceYuan")) ??
                num(at(item, "priceYuanDouble")),
              shop: textOf(at(item, "shopName")),
              location: textOf(at(item, "itemLoc")),
              sales_text: textOf(at(item, "orderPayUV")),
              image_url: textOf(at(item, "picUrlFull")),
            };
          },
          ["id", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "model", "itemList")),
    },
  },
  "jd-search-item-list-v1": {
    capability: {
      name: "jd.products.search",
      input: (asked) => ({ query: { keyword: asked.query, page: "1" } }),
      output: ({ response }) => ({
        products: entries(
          at(response.body, "data", "products"),
          (item) => {
            const id = textOf(at(item, "id"));
            const imgPath = textOf(at(item, "imageUrl"));
            const imageUrl =
              imgPath === undefined
                ? undefined
                : imgPath.startsWith("http")
                  ? imgPath
                  : `https://img14.360buyimg.com/n1/${imgPath}`;
            return {
              id,
              title: textOf(at(item, "title")),
              url:
                textOf(at(item, "landUrl")) ??
                (id === undefined
                  ? undefined
                  : `https://item.jd.com/${id}.html`),
              price_cny: num(at(item, "price")),
              shop: textOf(at(item, "shopName")),
              comments_text: textOf(at(item, "cc")),
              good_rate_pct: num(at(item, "gcp")),
              image_url: imageUrl,
            };
          },
          ["id", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "products")),
    },
  },
  "instagram-get-user-posts-v1": {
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "data", "items")),
    },
  },
  "instagram-get-post-detail-v1": {
    capability: {
      name: "instagram.post.get",
      input: (asked) => {
        const raw = String(asked.url);
        const match = raw.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
        return { query: { code: match?.[1] ?? raw } };
      },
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "id")),
    },
  },
  "instagram-get-post-comments-v1": {
    capability: {
      name: "instagram.post.comments",
      input: (asked) => {
        const raw = String(asked.url);
        const match = raw.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
        return { query: { code: match?.[1] ?? raw } };
      },
      output: ({ response }) => ({
        comments: entries(
          at(response.body, "data", "comments"),
          (c) => ({
            id: textOf(at(c, "pk") ?? at(c, "id")),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "comments")),
    },
  },
  "instagram-search-hashtag-posts-v1": {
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
        at(response.body, "code") === 0 &&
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
  "tiktok-get-post-detail-v1": {
    capability: {
      name: "tiktok.video.get",
      input: (asked) => ({ query: { postId: asked.video_id } }),
      output: ({ response }) => {
        const item = at(response.body, "data", "itemInfo", "itemStruct");
        const id = textOf(at(item, "id"));
        const author = textOf(at(item, "author", "uniqueId"));
        const stats = at(item, "stats");
        return {
          id,
          description: textOf(at(item, "desc")),
          author,
          url:
            id !== undefined && author !== undefined
              ? `https://www.tiktok.com/@${author}/video/${id}`
              : undefined,
          created_at: unixSecondsIso(at(item, "createTime")),
          views: wholeOf(at(stats, "playCount")),
          likes: wholeOf(at(stats, "diggCount")),
          comments: wholeOf(at(stats, "commentCount")),
          collects: wholeOf(at(stats, "collectCount")),
          shares: wholeOf(at(stats, "shareCount")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "itemInfo", "itemStruct", "id")),
    },
  },
  "tiktok-get-post-comment-v1": {
    capability: {
      name: "tiktok.video.comments",
      input: (asked) => ({ query: { awemeId: asked.video_id } }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "comments")),
    },
  },
  "youtube-get-channel-videos-v1": {
    capability: {
      name: "youtube.channel.videos",
      input: (asked) => ({ query: { channelId: asked.channel_id } }),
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
              views: wholeOf(at(v, "view_count")),
              duration: textOf(at(v, "duration")),
              published_at: textOf(at(v, "published_time")),
              thumbnail_url: textOf(at(v, "thumbnail")),
            };
          },
          ["id", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "videos")),
    },
  },
  "youtube-get-video-detail-v1": {
    capability: {
      name: "youtube.video.get",
      input: (asked) => ({ query: { videoId: asked.video_id } }),
      output: ({ input, response }) => {
        const d = at(response.body, "data");
        const id = textOf(at(d, "id")) ?? String(input.video_id);
        return {
          id,
          title: textOf(at(d, "title")),
          url: `https://www.youtube.com/watch?v=${id}`,
          description: textOf(at(d, "description")),
          channel: textOf(at(d, "channel", "name")),
          channel_id: textOf(at(d, "channel", "id")),
          duration_seconds: wholeOf(at(d, "lengthSeconds")),
          views: wholeOf(at(d, "viewCount")),
          likes: wholeOf(at(d, "likeCount")),
          published_at: isoOf(at(d, "publishedTime")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "title")),
    },
  },
  "youtube-get-video-comment-v1": {
    capability: {
      name: "youtube.video.comments",
      input: (asked) => ({ query: { videoId: asked.video_id } }),
      output: ({ response }) => ({
        comments: entries(
          at(response.body, "data", "comments"),
          (c) => {
            const raw = at(c, "content");
            return {
              id: textOf(at(c, "comment_id")),
              author: textOf(at(c, "author", "display_name")),
              text: typeof raw === "string" ? raw : undefined,
              likes: wholeOf(at(c, "like_count")),
              replies: wholeOf(at(c, "reply_count")),
              published_at: textOf(at(c, "published_time")),
            };
          },
          ["id", "text"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "comments")),
    },
  },
  "twitter-get-post-detail-v1": {
    capability: {
      name: "x.tweet.get",
      input: (asked) => ({ query: { tweetId: asked.tweet_id } }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "text")),
    },
  },
  "twitter-get-post-comments-v1": {
    capability: {
      name: "x.tweet.replies",
      input: (asked) => ({ query: { tweetId: asked.tweet_id } }),
      output: ({ response }) => ({
        replies: entries(
          at(response.body, "data", "timeline"),
          (item) => {
            const id = textOf(at(item, "tweet_id"));
            const author =
              textOf(at(item, "screen_name")) ??
              textOf(at(item, "user_info", "screen_name"));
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
              likes: wholeOf(at(item, "favorites")),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "timeline")),
    },
  },
  "linkedin-get-company-detail-v1": {
    capability: {
      name: "linkedin.company.profile",
      input: (asked) => {
        const raw = String(asked.url);
        const match = raw.match(/\/company\/([^/?#]+)/i);
        return { query: { company: match?.[1] ?? raw } };
      },
      output: ({ response }) => {
        const d = at(response.body, "data");
        return {
          id: textOf(at(d, "company_id")),
          handle: textOf(at(d, "company_slug")),
          name: textOf(at(d, "company_name")),
          url: textOf(at(d, "company_linkedin_url")),
          description: textOf(at(d, "company_description")),
          slogan: textOf(at(d, "company_slogan")),
          website: textOf(at(d, "company_website")),
          industry: textOf(at(d, "company_industry")),
          followers: wholeOf(at(d, "company_followers")),
          size: textOf(at(d, "company_size")),
          location: textOf(at(d, "company_headquarters")),
          image_url: textOf(at(d, "company_logo_url")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "company_name")),
    },
  },
  "linkedin-get-user-detail-v1": {
    capability: {
      name: "linkedin.person.profile",
      input: (asked) => {
        const raw = String(asked.url);
        const match = raw.match(/\/in\/([^/?#]+)/i);
        return { query: { username: match?.[1] ?? raw } };
      },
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "name")),
    },
  },
  "facebook-search-post-v1": {
    capability: {
      name: "facebook.posts.search",
      input: (asked) => ({ query: { keyword: asked.query } }),
      output: ({ response }) => ({
        posts: entries(
          at(response.body, "data", "results"),
          (p) => ({
            id: textOf(at(p, "post_id")),
            url: textOf(at(p, "url")),
            author: textOf(at(p, "author", "name")),
            text: textOf(at(p, "message")),
            reactions: wholeOf(at(p, "reactions_count")),
            comments: wholeOf(at(p, "comments_count")),
            shares: wholeOf(at(p, "reshare_count")),
            created_at: unixSecondsIso(at(p, "timestamp")),
          }),
          ["id"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "results")),
    },
  },
  "xiaohongshu-get-user-v3": {
    capability: {
      name: "xiaohongshu.user.profile",
      input: (asked) => ({ query: { userId: asked.user_id } }),
      output: ({ response }) => {
        const d = at(response.body, "data");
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "userid")),
    },
  },
  "xiaohongshu-get-user-note-list-v4": {
    capability: {
      name: "xiaohongshu.user.notes",
      input: (asked) => ({ query: { userId: asked.user_id } }),
      output: ({ response }) => ({
        notes: entries(
          at(response.body, "data", "notes"),
          (n) => {
            const id = textOf(at(n, "id"));
            return {
              id,
              title:
                textOf(at(n, "title")) ?? textOf(at(n, "desc"))?.slice(0, 80),
              type: textOf(at(n, "type")),
              author: textOf(at(n, "user", "nickname")),
              url:
                id === undefined
                  ? undefined
                  : `https://www.xiaohongshu.com/explore/${id}`,
              likes: wholeOf(at(n, "likes")),
              created_at: unixSecondsIso(
                at(n, "time") ?? at(n, "last_update_time"),
              ),
              image_url: textOf(at(n, "images_list", 0, "url")),
            };
          },
          ["id", "title"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "notes")),
    },
  },
  "xiaohongshu-get-note-detail-v1": {
    capability: {
      name: "xiaohongshu.note.get",
      input: (asked) => ({ query: { noteId: asked.note_id } }),
      output: ({ response }) => {
        const note = at(response.body, "data", 0, "note_list", 0);
        const id = textOf(at(note, "id"));
        return {
          id,
          title:
            textOf(at(note, "title")) ?? textOf(at(note, "desc"))?.slice(0, 80),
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
          created_at: unixSecondsIso(at(note, "time")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", 0, "note_list", 0, "id")),
    },
  },
  "xiaohongshu-get-note-comment-v2": {
    capability: {
      name: "xiaohongshu.note.comments",
      input: (asked) => ({ query: { noteId: asked.note_id } }),
      output: ({ response }) => ({
        comments: entries(
          at(response.body, "data", "comments"),
          (c) => ({
            id: textOf(at(c, "id")),
            author: textOf(at(c, "user", "nickname")),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "comments")),
    },
  },
  "xiaohongshu-search-user-v2": {
    capability: {
      name: "xiaohongshu.users.search",
      input: (asked) => ({ query: { keyword: asked.query, page: 1 } }),
      output: ({ response }) => ({
        users: entries(
          at(response.body, "data", "users"),
          (u) => {
            const id = textOf(at(u, "id"));
            return {
              id,
              name: textOf(at(u, "name")),
              red_id: textOf(at(u, "red_id")),
              summary: textOf(at(u, "sub_title")),
              url:
                id === undefined
                  ? undefined
                  : `https://www.xiaohongshu.com/user/profile/${id}`,
              image_url: textOf(at(u, "image")),
            };
          },
          ["id", "name"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "users")),
    },
  },
  "douyin-get-user-detail-v3": {
    capability: {
      name: "douyin.user.profile",
      input: (asked) => ({ query: { secUid: asked.sec_uid } }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "user", "sec_uid")),
    },
  },
  "douyin-get-user-video-list-v1": {
    capability: {
      name: "douyin.user.videos",
      input: (asked) => ({ query: { secUid: asked.sec_uid } }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "aweme_list")),
    },
  },
  "douyin-get-video-comment-v1": {
    capability: {
      name: "douyin.video.comments",
      input: (asked) => ({ query: { awemeId: asked.video_id, page: 1 } }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "comments")),
    },
  },
  "bilibili-get-video-detail-v2": {
    capability: {
      name: "bilibili.video.get",
      input: (asked) => ({ query: { bvid: asked.bvid } }),
      output: ({ response }) => {
        const video = at(response.body, "data", "videoData");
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "videoData", "bvid")),
    },
  },
  "bilibili-search-video-v2": {
    capability: {
      name: "bilibili.videos.search",
      input: (asked) => ({ query: { keyword: asked.query, page: "1" } }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "data", "result")),
    },
  },
  "bilibili-get-user-video-list-v2": {
    capability: {
      name: "bilibili.user.videos",
      input: (asked) => ({ query: { uid: asked.user_id } }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "data", "item")),
    },
  },
  "bilibili-get-video-comment-v2": {
    capability: {
      name: "bilibili.video.comments",
      input: (asked) => ({ query: { aid: asked.aid } }),
      output: ({ response }) => ({
        comments: entries(
          at(response.body, "data", "data", "replies"),
          (r) => ({
            id: textOf(at(r, "rpid_str")),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "data", "replies")),
    },
  },
  "zhihu-search-v1": {
    capability: {
      name: "zhihu.content.search",
      input: (asked) => ({ query: { keyword: asked.query } }),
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
        at(response.body, "code") === 0 &&
        !listOf(at(response.body, "data", "data")).some(
          (entry) => at(entry, "type") === "search_result",
        ),
    },
  },
  "zhihu-get-user-info-v1": {
    capability: {
      name: "zhihu.user.profile",
      input: (asked) => ({ query: { userUrlToken: asked.url_token } }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "url_token")),
    },
  },
  "kuaishou-search-video-v2": {
    capability: {
      name: "kuaishou.videos.search",
      input: (asked) => ({ query: { keyword: asked.query, page: 1 } }),
      output: ({ response }) => ({
        videos: entries(
          at(response.body, "data", "feeds"),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "feeds")),
    },
  },
  "weixin-get-account-basic-info-v1": {
    capability: {
      name: "wechat.account.get",
      input: (asked) => ({ query: { name: asked.name } }),
      output: ({ response }) => {
        const d =
          at(response.body, "data", "data") ?? at(response.body, "data");
        return {
          name: textOf(at(d, "name")),
          wxid: textOf(at(d, "wxid")),
          biz: textOf(at(d, "biz")),
          account_type: textOf(at(d, "type")),
          description: textOf(at(d, "desc")),
          image_url: textOf(at(d, "avatar")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "data", "name")) &&
        !filled(at(response.body, "data", "name")),
    },
  },
  "amazon-get-product-detail-v1": {
    capability: {
      name: "amazon.product.get",
      input: (asked) => {
        const country = amazonCountryOf(asked.country);
        return country instanceof Declined
          ? country
          : { query: { asin: asked.asin, country } };
      },
      output: ({ input, response }) => {
        const d = at(response.body, "data");
        const asin = textOf(at(d, "asin")) ?? String(input.asin);
        const rawPrice = textOf(at(d, "product_price"));
        const price =
          num(at(d, "product_price_value")) ??
          (rawPrice === undefined
            ? undefined
            : num(rawPrice.replace(/[^0-9.]/g, "")));
        return {
          asin,
          title: textOf(at(d, "product_title")),
          url:
            textOf(at(d, "product_url")) ?? `https://www.amazon.com/dp/${asin}`,
          brand: textOf(at(d, "product_details", "Brand")),
          price,
          currency: textOf(at(d, "currency")),
          rating: num(at(d, "product_star_rating")),
          ratings_count: wholeOf(at(d, "product_num_ratings")),
          image_url: textOf(at(d, "product_photo")),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "product_title")),
    },
  },
  "amazon-get-product-top-reviews-v1": {
    capability: {
      name: "amazon.product.reviews",
      input: (asked) => {
        const country = amazonCountryOf(asked.country);
        return country instanceof Declined
          ? country
          : { query: { asin: asked.asin, country } };
      },
      output: ({ response }) => ({
        reviews: entries(
          at(response.body, "data", "reviews"),
          (r) => ({
            id: textOf(at(r, "review_id")),
            title: textOf(at(r, "review_title")),
            text: textOf(at(r, "review_comment")),
            rating: num(at(r, "review_star_rating")),
            author: textOf(at(r, "review_author")),
            date_text: textOf(at(r, "review_date")),
            verified_purchase:
              typeof at(r, "is_verified_purchase") === "boolean"
                ? at(r, "is_verified_purchase")
                : undefined,
          }),
          ["id", "text"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "reviews")),
    },
  },
  "amazon-get-best-sellers-v1": {
    capability: {
      name: "amazon.bestsellers.list",
      input: (asked) => {
        const country = amazonCountryOf(asked.country);
        return country instanceof Declined
          ? country
          : {
              query: {
                category: String(asked.category).replace(/^\/+|\/+$/g, ""),
                country,
              },
            };
      },
      output: ({ response }) => ({
        products: entries(
          at(response.body, "data", "best_sellers"),
          (item) => {
            const asin = textOf(at(item, "asin"));
            const rawPrice = textOf(at(item, "product_price"));
            const price =
              rawPrice === undefined
                ? undefined
                : num(rawPrice.replace(/[^0-9.]/g, ""));
            return {
              rank: wholeOf(at(item, "rank")),
              asin,
              title: textOf(at(item, "product_title")),
              url:
                textOf(at(item, "product_url")) ??
                (asin === undefined
                  ? undefined
                  : `https://www.amazon.com/dp/${asin}`),
              price,
              rating: num(at(item, "product_star_rating")),
              ratings_count: wholeOf(at(item, "product_num_ratings")),
              image_url: textOf(at(item, "product_photo")),
            };
          },
          ["asin", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "best_sellers")),
    },
  },
  "amazon-get-category-products-v1": {
    capability: {
      name: "amazon.category.products",
      input: (asked) => {
        const country = amazonCountryOf(asked.country);
        return country instanceof Declined
          ? country
          : {
              query: {
                categoryId: String(asked.category_id),
                country,
              },
            };
      },
      output: ({ response }) => ({
        products: entries(
          at(response.body, "data", "products"),
          (item) => {
            const asin = textOf(at(item, "asin"));
            const rawPrice = textOf(at(item, "product_price"));
            const price =
              rawPrice === undefined
                ? undefined
                : num(rawPrice.replace(/[^0-9.]/g, ""));
            return {
              asin,
              title: textOf(at(item, "product_title")),
              url:
                textOf(at(item, "product_url")) ??
                (asin === undefined
                  ? undefined
                  : `https://www.amazon.com/dp/${asin}`),
              price,
              currency: textOf(at(item, "currency")),
              rating: num(at(item, "product_star_rating")),
              ratings_count: wholeOf(at(item, "product_num_ratings")),
              is_best_seller:
                typeof at(item, "is_best_seller") === "boolean"
                  ? at(item, "is_best_seller")
                  : undefined,
              image_url: textOf(at(item, "product_photo")),
            };
          },
          ["asin", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "products")),
    },
  },
  "tiktok-shop-search-products-v1": {
    capability: {
      name: "tiktok.shop.search",
      input: (asked) => ({
        query: {
          keyword: asked.query,
          region: typeof asked.region === "string" ? asked.region : "US",
        },
      }),
      output: ({ response }) => ({
        products: entries(
          at(response.body, "data", "data", "products"),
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
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "data", "products")),
    },
  },
  "1688-search-item-list-v2": {
    capability: {
      name: "alibaba1688.products.search",
      input: (asked) => ({
        query: {
          keyword: asked.query,
          page: 1,
          ...(typeof asked.limit === "number" ? { pageSize: asked.limit } : {}),
        },
      }),
      output: ({ response }) => ({
        products: entries(
          at(response.body, "data", "items"),
          (item) => {
            const rawId = at(item, "item_id");
            const id =
              typeof rawId === "number" || typeof rawId === "string"
                ? String(rawId)
                : undefined;
            return {
              id,
              title: textOf(at(item, "title")),
              url:
                textOf(at(item, "product_url")) ??
                (id === undefined
                  ? undefined
                  : `https://detail.1688.com/offer/${id}.html`),
              price_cny:
                num(at(item, "price")) ??
                num(at(item, "price_info", "sale_price")),
              supplier: textOf(at(item, "shop_info", "company_name")),
              is_factory:
                typeof at(item, "shop_info", "is_factory") === "boolean"
                  ? at(item, "shop_info", "is_factory")
                  : undefined,
              sales_count: wholeOf(at(item, "sale_info", "sale_quantity_int")),
              image_url: textOf(at(item, "img")),
            };
          },
          ["id", "title", "url"],
        ),
      }),
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "items")),
    },
  },
  "douyin-xingtu-gw-api-gsearch-search-for-author-square-v1": {
    capability: {
      name: "douyin.creators.commercial",
      input: (asked) => ({ query: { keyword: asked.query, page: 1 } }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "authors")),
    },
  },
  "douyin-xingtu-gw-api-data-sp-author-audience-distribution-v1": {
    capability: {
      name: "douyin.creator.audience",
      input: (asked) => ({ query: { oAuthorId: asked.kol_id } }),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "distributions")),
    },
  },
  "xiaohongshu-pgy-api-solar-cooperator-blogger-v2-v1": {
    capability: {
      name: "xiaohongshu.creators.commercial",
      input: (asked) => ({ query: { keyword: asked.query, page: 1 } }),
      output: ({ response }) => ({
        creators: entries(
          at(response.body, "data", "kols"),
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "kols")),
    },
  },
  "xiaohongshu-pgy-api-solar-cooperator-user-blogger-userid-v1": {
    capability: {
      name: "xiaohongshu.creator.commercial",
      input: (asked) => ({ query: { userId: asked.user_id } }),
      output: ({ input, response }) => {
        const d = at(response.body, "data");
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
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "name")),
    },
  },
  "xiaohongshu-pgy-api-solar-kol-data-userid-fans-profile-v1": {
    capability: {
      name: "xiaohongshu.creator.audience",
      input: (asked) => ({ query: { userId: asked.user_id } }),
      output: ({ input, response }) => {
        const d = at(response.body, "data");
        return {
          user_id: String(input.user_id),
          female_ratio: num(at(d, "gender", "female")),
          male_ratio: num(at(d, "gender", "male")),
          ages: entries(
            at(d, "ages"),
            (a) => ({
              group: textOf(at(a, "group")),
              ratio: num(at(a, "percent")),
            }),
            ["group", "ratio"],
            20,
          ),
          interests: entries(
            at(d, "interests"),
            (i) => ({
              name: textOf(at(i, "name")),
              ratio: num(at(i, "percent")),
            }),
            ["name", "ratio"],
            20,
          ),
        };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "ages")),
    },
  },
  "weibo-hot-search-v1": {
    capability: {
      name: "weibo.trending.list",
      input: () => ({}),
      output: ({ response }) => {
        const topics = listOf(
          at(response.body, "data", "data", "realtime"),
        ).flatMap((entry, index) => {
          const title = textOf(at(entry, "word")) ?? textOf(at(entry, "note"));
          if (title === undefined) return [];
          const heat = wholeOf(at(entry, "num"));
          const label =
            textOf(at(entry, "label_name")) ?? textOf(at(entry, "icon_desc"));
          return [
            {
              rank: wholeOf(at(entry, "realpos")) ?? index + 1,
              title,
              ...(heat === undefined ? {} : { heat }),
              ...(label === undefined ? {} : { label }),
            },
          ];
        });
        return { topics };
      },
    },
    noResult: {
      when: ({ response }) =>
        at(response.body, "code") === 0 &&
        !filled(at(response.body, "data", "data", "realtime")),
    },
  },
};
