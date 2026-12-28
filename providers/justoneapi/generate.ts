// Writes the operations of providers/justoneapi from the OpenAPI document that Just One API
// publishes.
//
//   bun providers/justoneapi/generate.ts && bunx biome check --write providers/justoneapi
//
// Just One API reads the public data of Chinese platforms and a few others: the products, shops,
// reviews and searches of Taobao, Tmall, JD, 1688, Xianyu, Dewu and Shopee, and the posts, videos
// and creators of Douyin, Xiaohongshu, Weibo, WeChat, Bilibili, Zhihu and the like. Its document
// has the access token as a parameter of every request, which here is the key, so it is taken out
// of each operation's input. An operation is named by its path (`taobao-get-item-detail-v1`) and
// listed under its tag, which is a platform. Left out, and written in generated/skipped.ts:
// - what the provider says is deprecated;

// - the 14 requests that take their token in a form-encoded body, which is not sent.
import { fetchJson, generate } from "../generate-openapi";

const URL = "https://docs.justoneapi.com/openapi.json";

/** A tag as a heading of at most 40 letters: what is in parentheses is the platform's other name. */
const heading = (tag: string) =>
  tag.length <= 40 ? tag : tag.replace(/\s*\([^)]*\)/g, "").slice(0, 40);

generate({
  provider: "justoneapi",
  source: URL,
  document: await fetchJson(URL),
  // The searches and the image conversion are POSTs for the sake of their input, and read.
  read: [
    "post-api-weixin-search-account-v1",
    "post-api-weixin-channels-search-account-v2",
    "post-api-weixin-channels-search-account-v3",
    "post-api1688-convert-image-v1",
  ],
  prepare: (operation) => {
    if (Array.isArray(operation.parameters))
      operation.parameters = (
        operation.parameters as Record<string, unknown>[]
      ).filter((parameter) => parameter.name !== "token");
  },
  place: (found) =>
    found.deprecated
      ? { skip: "The provider says it is deprecated" }
      : heading(found.tags[0] ?? "Other"),
  rename: (found) =>
    found.path
      .replace(/^\/api\//, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-"),
});
