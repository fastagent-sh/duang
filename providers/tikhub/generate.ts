// Writes the operations of providers/tikhub from the OpenAPI document that TikHub publishes.
//
//   bun providers/tikhub/generate.ts && bunx biome check --write providers/tikhub
//
// TikHub serves the public data of Douyin, TikTok, Xiaohongshu, Bilibili, Kuaishou, Weibo,
// WeChat, Instagram, YouTube, Twitter, Reddit and others. Its document is FastAPI's, so each
// operation has an id that repeats its own path, and each summary, description and parameter is
// written in Chinese and then in English; this keeps the English and names an operation by its
// path (`tiktok-web-fetch-user-profile`). Each is listed under its tag, which is a platform's API.
// Left out, and written in generated/skipped.ts:
// - the account's own requests (`TikHub-User-API`: its balance, its usage), the health checks,
//   the demos, the downloader's version and the iOS shortcut's;
// - what only sends a person to an app (`open_*_app_to_send_private_message`) or is a part of
//   signing in (`encrypt_decrypt_login_request`);
// - what needs a cookie of a signed-in account, which is the account's own and not data.
import { fetchJson, generate } from "../generate-openapi";

const URL = "https://api.tikhub.io/openapi.json";
const HAS_CJK = /[\u3400-\u9fff]/;

/** The English of text written as `中文/English`, or of text that has no Chinese. */
function english(text: unknown): unknown {
  if (typeof text !== "string" || !HAS_CJK.test(text)) return text;
  const at = text.lastIndexOf("/");
  const after = at < 0 ? "" : text.slice(at + 1).trim();
  return after !== "" && !HAS_CJK.test(after) ? after : text;
}

/** The English part of a description that has a `# [中文]` part and a `# [English]` one. */
function describe(text: unknown): unknown {
  if (typeof text !== "string") return text;
  const found = /# \[English\]\n([\s\S]*?)(?:\n# \[|$)/.exec(text);
  if (found === null) return text;
  return (found[1] as string)
    .replace(/^###\s*(.+?):?\s*$/gm, "$1:")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

generate({
  provider: "tikhub",
  source: URL,
  document: await fetchJson(URL),
  prepare: (operation, { method, path }) => {
    operation.operationId = `${method === "POST" ? "post-" : ""}${path.replace(/^\/api\/v1\//, "")}`;
    operation.summary = english(operation.summary);
    operation.description = describe(operation.description);
    if (Array.isArray(operation.parameters))
      for (const parameter of operation.parameters as Record<
        string,
        unknown
      >[]) {
        const schema = parameter.schema as Record<string, unknown> | undefined;
        for (const holder of [parameter, schema])
          if (holder?.description !== undefined)
            holder.description = english(holder.description);
      }
  },
  place: (found) => {
    const tag = found.tags[0] ?? "";
    if (
      [
        "Demo-API",
        "Health-Check",
        "TikHub-User-API",
        "TikHub-Downloader-API",
        "iOS-Shortcut",
      ].includes(tag)
    )
      return { skip: `${tag} is not about a platform's data` };
    if (/send_private_message|send-private-message/.test(found.path))
      return { skip: "It only opens an app" };
    if (/encrypt_decrypt_login_request/.test(found.path))
      return { skip: "It is a part of signing in" };
    if (found.required.some((name) => name.toLowerCase() === "cookie"))
      return { skip: "It needs the cookie of a signed-in account" };
    return tag.replace(/-API$/, "").replace(/-/g, " ").slice(0, 40) || "Other";
  },
});
